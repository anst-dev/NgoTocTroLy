/**
 * Unit test createAbpAuth (fetch mock, deterministic):
 * - Mặc định (`authMode: 'bearer'`):
 *   - signInWithEmailPassword: POST /connect/token (credentials: 'omit') → lưu token → hydrate application-configuration bằng Bearer.
 *   - Map role: 'admin' / 'ADMIN_ELDER' (không phân biệt hoa-thường) → ADMIN_ELDER, còn lại → MEMBER.
 *   - Bootstrap hydrate từ tokenStore (và auto-refresh khi sắp hết hạn / 401).
 *   - Cross-origin không có token → không gọi cookie application-configuration; same-origin fallback cookie.
 *   - invalid_grant → 'Sai tài khoản hoặc mật khẩu.'; HTTP 500 JSON error.message → fail đúng message.
 *   - registerWithEmailPassword: POST /api/account/register (không CSRF, credentials: 'omit') → delegate signIn.
 *   - signOut: revoke token (/connect/revocat) + xóa tokenStore + reset state.
 * - Tương thích ngược (`authMode: 'cookie'`): login + CSRF + hydrate + logout qua cookie.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAbpAuth } from './abpAuth';
import { defaultAbpTokenStore } from './abpTokenStore';

const APP_CONFIG_FRAGMENT = 'application-configuration';
const TOKEN_FRAGMENT = '/connect/token';
const REVOKE_FRAGMENT = '/connect/revocat';
const GOOGLE_FAIL = 'Backend ABP hiện chỉ hỗ trợ đăng nhập bằng tài khoản/mật khẩu.';

const signedInUser = {
  isAuthenticated: true,
  id: 'uid_abp',
  userName: 'ngoa',
  name: 'Ngô Văn A',
  email: 'ngoa@example.com',
  roles: ['member'],
};

const configRes = (currentUser: unknown): Response =>
  new Response(JSON.stringify({ currentUser, auth: { policies: {} } }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

const jsonRes = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const tokenRes = (accessToken = 'access_1', refreshToken = 'refresh_1', expiresIn = 3600): Response =>
  jsonRes({ access_token: accessToken, refresh_token: refreshToken, expires_in: expiresIn, token_type: 'Bearer' });

const setXsrfCookie = (value: string): void => {
  document.cookie = `XSRF-TOKEN=${value}`;
};

const clearXsrfCookie = (): void => {
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
};

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('createAbpAuth (bearer) — bootstrap hydrate phiên', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
  });

  it('token còn hạn trong store → hydrate qua Bearer (credentials: omit)', async () => {
    defaultAbpTokenStore.set({
      accessToken: 'stored_access',
      refreshToken: 'stored_refresh',
      expiresAt: Date.now() + 3_600_000,
    });
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).includes(APP_CONFIG_FRAGMENT)) {
        expect(init?.credentials).toBe('omit');
        expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer stored_access');
        return configRes(signedInUser);
      }
      throw new Error(`unexpected fetch: ${String(url)}`);
    });

    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    await vi.waitFor(() => expect(repo.auth.get().isSignedIn).toBe(true));
    expect(repo.auth.get()).toMatchObject({
      isFirebaseConfigured: true,
      uid: 'uid_abp',
      email: 'ngoa@example.com',
      displayName: 'Ngô Văn A',
      role: 'MEMBER',
      isBusy: false,
    });
  });

  it('token sắp hết hạn → auto refresh rồi hydrate bằng access_token mới', async () => {
    defaultAbpTokenStore.set({
      accessToken: 'old_access',
      refreshToken: 'valid_refresh',
      expiresAt: Date.now() + 10_000, // < skew 60s
    });
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.includes(TOKEN_FRAGMENT)) {
        expect(String(init?.body)).toContain('grant_type=refresh_token');
        expect(String(init?.body)).toContain('refresh_token=valid_refresh');
        return tokenRes('fresh_access', 'fresh_refresh', 3600);
      }
      if (u.includes(APP_CONFIG_FRAGMENT)) {
        expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer fresh_access');
        return configRes({ ...signedInUser, name: '' });
      }
      throw new Error(`unexpected fetch: ${u}`);
    });

    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    await vi.waitFor(() => expect(repo.auth.get().isSignedIn).toBe(true));
    expect(repo.auth.get().displayName).toBe('ngoa');
    expect(defaultAbpTokenStore.get()?.accessToken).toBe('fresh_access');
  });

  it('cross-origin không có token → KHÔNG gọi application-configuration bằng cookie', async () => {
    fetchMock.mockImplementation(async () => configRes(signedInUser));
    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(repo.auth.get().isSignedIn).toBe(false);
  });

  it('same-origin (baseUrl rỗng) không có token → fallback hydrate cookie ABP', async () => {
    fetchMock.mockImplementation(async () => configRes(signedInUser));
    const repo = createAbpAuth('');
    await vi.waitFor(() => expect(repo.auth.get().isSignedIn).toBe(true));
    expect(fetchMock.mock.calls[0][1]?.credentials).toBe('include');
  });

  it.each([
    [['admin'], 'ADMIN_ELDER'],
    [['Admin'], 'ADMIN_ELDER'],
    [['ADMIN_ELDER'], 'ADMIN_ELDER'],
    [['member'], 'MEMBER'],
    [[], 'MEMBER'],
  ])('roles %j → %s', async (roles: string[], expected: string) => {
    defaultAbpTokenStore.set({
      accessToken: 'tok_role',
      refreshToken: 'ref_role',
      expiresAt: Date.now() + 3_600_000,
    });
    fetchMock.mockImplementation(async () => configRes({ ...signedInUser, roles }));
    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    await vi.waitFor(() => expect(repo.auth.get().isSignedIn).toBe(true));
    expect(repo.auth.get().role).toBe(expected);
  });
});

describe('createAbpAuth (bearer) — signInWithEmailPassword & register', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let calls: Array<{ url: string; init?: RequestInit }>;

  beforeEach(() => {
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
    calls = [];
    fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      throw new Error(`unexpected fetch: ${String(url)}`);
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
  });

  it('POST /connect/token (omit, urlencoded) → lưu token → hydrate Bearer', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      const u = String(url);
      if (u.includes(TOKEN_FRAGMENT)) return tokenRes('acc_ok', 'ref_ok', 1800);
      if (u.includes(APP_CONFIG_FRAGMENT)) return configRes({ ...signedInUser, roles: ['admin'] });
      throw new Error(`unexpected fetch: ${u}`);
    });

    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    const result = await repo.signInWithEmailPassword('  admin@abp.io ', 'matkhau');
    expect(result.ok).toBe(true);
    expect(repo.auth.get()).toMatchObject({ isSignedIn: true, uid: 'uid_abp', role: 'ADMIN_ELDER', isBusy: false });
    expect(defaultAbpTokenStore.get()).toMatchObject({ accessToken: 'acc_ok', refreshToken: 'ref_ok' });

    const tokCall = calls.find((c) => c.url.includes(TOKEN_FRAGMENT))!;
    expect(tokCall.url).toBe('https://abp.tuananh.io.vn/connect/token');
    expect(tokCall.init?.method).toBe('POST');
    expect(tokCall.init?.credentials).toBe('omit');
    expect((tokCall.init?.headers as Record<string, string>)['Content-Type']).toBe('application/x-www-form-urlencoded');
    const params = new URLSearchParams(String(tokCall.init?.body));
    expect(params.get('grant_type')).toBe('password');
    expect(params.get('client_id')).toBe('AbpSupabaseApp_App');
    expect(params.get('username')).toBe('admin@abp.io');
    expect(params.get('password')).toBe('matkhau');
    expect(params.get('scope')).toContain('AbpSupabaseApp');

    const cfgCall = calls.find((c) => c.url.includes(APP_CONFIG_FRAGMENT))!;
    expect(cfgCall.init?.credentials).toBe('omit');
    expect((cfgCall.init?.headers as Record<string, string>)['Authorization']).toBe('Bearer acc_ok');
  });

  it('invalid_grant → map thông điệp tiếng Việt rõ ràng', async () => {
    fetchMock.mockImplementation(async () =>
      jsonRes({ error: 'invalid_grant', error_description: 'Invalid username or password!' }, 400),
    );
    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    const result = await repo.signInWithEmailPassword('ngoa@example.com', 'sai');
    expect(result).toEqual({ ok: false, error: 'Sai tài khoản hoặc mật khẩu.' });
    expect(repo.auth.get()).toMatchObject({ isSignedIn: false, isBusy: false, errorMessage: 'Sai tài khoản hoặc mật khẩu.' });
    expect(defaultAbpTokenStore.get()).toBeNull();
  });

  it('HTTP 500 JSON { error: { message } } → fail đúng message ABP', async () => {
    fetchMock.mockImplementation(async () => jsonRes({ error: { message: 'Máy chủ quá tải' } }, 500));
    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    const result = await repo.signInWithEmailPassword('ngoa@example.com', 'mk');
    expect(result).toEqual({ ok: false, error: 'Máy chủ quá tải' });
  });

  it('registerWithEmailPassword: không CSRF, credentials omit, delegate /connect/token', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      const u = String(url);
      if (u.includes('/api/account/register')) return jsonRes({});
      if (u.includes(TOKEN_FRAGMENT)) return tokenRes('acc_new', 'ref_new');
      if (u.includes(APP_CONFIG_FRAGMENT)) return configRes(signedInUser);
      throw new Error(`unexpected fetch: ${u}`);
    });

    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    const result = await repo.registerWithEmailPassword('moi@example.com', 'matkhau', 'Tên Hiển Thị');
    expect(result.ok).toBe(true);
    expect(repo.auth.get().isSignedIn).toBe(true);

    const reg = calls.find((c) => c.url.includes('/api/account/register'))!;
    expect(reg.init?.credentials).toBe('omit');
    expect((reg.init?.headers as Record<string, string>)['RequestVerificationToken']).toBeUndefined();
    expect(JSON.parse(String(reg.init?.body))).toEqual({
      userName: 'moi@example.com',
      emailAddress: 'moi@example.com',
      password: 'matkhau',
      appName: 'MVC',
    });
    expect(calls.some((c) => c.url.includes(TOKEN_FRAGMENT))).toBe(true);
  });

  it('signOut: xóa tokenStore, reset state và revoke qua /connect/revocat', async () => {
    defaultAbpTokenStore.set({
      accessToken: 'acc_bye',
      refreshToken: 'ref_bye',
      expiresAt: Date.now() + 3_600_000,
    });
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      const u = String(url);
      if (u.includes(APP_CONFIG_FRAGMENT)) return configRes(signedInUser);
      if (u.includes(REVOKE_FRAGMENT)) return new Response('', { status: 200 });
      throw new Error(`unexpected fetch: ${u}`);
    });

    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    await vi.waitFor(() => expect(repo.auth.get().isSignedIn).toBe(true));

    await repo.signOut();
    expect(defaultAbpTokenStore.get()).toBeNull();
    expect(repo.auth.get().isSignedIn).toBe(false);
    const rev = calls.find((c) => c.url.includes(REVOKE_FRAGMENT))!;
    expect(rev.url).toBe('https://abp.tuananh.io.vn/connect/revocat');
    expect(rev.init?.credentials).toBe('omit');
    expect(String(rev.init?.body)).toContain('token=ref_bye');
  });

  it('signInWithGoogle → fail đúng chuỗi; clearError xóa errorMessage', async () => {
    const repo = createAbpAuth('https://abp.tuananh.io.vn');
    expect(await repo.signInWithGoogle()).toEqual({ ok: false, error: GOOGLE_FAIL });
    repo.clearError();
    expect(repo.auth.get().errorMessage).toBeNull();
  });
});

describe('createAbpAuth (cookie mode) — tương thích ngược', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let calls: Array<{ url: string; init?: RequestInit }>;

  beforeEach(() => {
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
    calls = [];
    fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      throw new Error(`unexpected fetch: ${String(url)}`);
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
  });

  it('login cookie gắn CSRF RequestVerificationToken + logout GET /api/account/logout', async () => {
    setXsrfCookie('tok_cookie');
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      const u = String(url);
      if (u.includes(APP_CONFIG_FRAGMENT)) return configRes(signedInUser);
      if (u.includes('/api/account/login')) return jsonRes({ result: 1 });
      if (u.includes('/api/account/logout')) return new Response('', { status: 200 });
      throw new Error(`unexpected fetch: ${u}`);
    });

    const repo = createAbpAuth('', { authMode: 'cookie' });
    await vi.waitFor(() => expect(repo.auth.get().isSignedIn).toBe(true));

    const loginRes = await repo.signInWithEmailPassword('ngoa@example.com', 'mk');
    expect(loginRes.ok).toBe(true);
    const loginCall = calls.find((c) => c.url.includes('/api/account/login'))!;
    expect(loginCall.init?.credentials).toBe('include');
    expect((loginCall.init?.headers as Record<string, string>)['RequestVerificationToken']).toBe('tok_cookie');

    await repo.signOut();
    expect(calls.some((c) => c.url.includes('/api/account/logout'))).toBe(true);
    expect(repo.auth.get().isSignedIn).toBe(false);
  });
});
