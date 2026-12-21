/**
 * Unit test abpApiAdapter (fetch mock, deterministic):
 * - Bearer mode: dùng baseUrl đầy đủ, gắn Authorization: Bearer, credentials: 'omit', bỏ CSRF/prime,
 *   và retry đúng 1 lần sau force-refresh khi gặp 401 (cả setDoc/get() lẫn getDoc()).
 * - Cookie fallback mode: header RequestVerificationToken từ cookie XSRF-TOKEN có sẵn + lazy prime khi thiếu.
 * - writeBatch: set() không gọi HTTP, commit() thực thi với concurrency tối đa 5.
 * - updateDoc: doc 404 → throw đúng chuỗi, không PUT; doc có → PUT merge=true.
 * - getDoc: 200 trả HTML → lỗi sạch (không SyntaxError).
 * - where() + limit(): >1 where bỏ maxResultCount server-side, slice sau khi lọc client.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createAbpApiAdapter } from './abpApiAdapter';
import { defaultAbpTokenStore, type AbpTokenProvider } from './abpTokenStore';

const APP_CONFIG_FRAGMENT = 'application-configuration';

const jsonRes = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const htmlRes = (status = 200): Response =>
  new Response('<html><body>Trang đăng nhập</body></html>', {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });

const setXsrfCookie = (value: string): void => {
  document.cookie = `XSRF-TOKEN=${value}`;
};

const clearXsrfCookie = (): void => {
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
};

/** Nhả hết microtask + macrotask đang treo để fetch mock chạy xong lượt hiện tại. */
const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('createAbpApiAdapter — Bearer cross-origin mode', () => {
  let fetchMock: Mock;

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

  it('gửi Authorization: Bearer + credentials: omit tới baseUrl, bỏ qua XSRF-TOKEN/prime', async () => {
    defaultAbpTokenStore.set({
      accessToken: 'tok_bearer',
      refreshToken: 'ref_bearer',
      expiresAt: Date.now() + 3_600_000,
    });
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return jsonRes({ collection: 'members', id: 'm1', data: { name: 'Ngô A' } });
    });

    const adapter = createAbpApiAdapter('https://abp.tuananh.io.vn/');
    await adapter.setDoc('members', 'm1', { name: 'Ngô A' });

    expect(calls.length).toBe(1);
    expect(calls[0].url).toBe('https://abp.tuananh.io.vn/api/app/cloud-document/members/m1');
    expect(calls[0].init?.credentials).toBe('omit');
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer tok_bearer');
    expect(headers['RequestVerificationToken']).toBeUndefined();
    expect(calls.some((c) => c.url.includes(APP_CONFIG_FRAGMENT))).toBe(false);
  });

  it('401 trên setDoc và getDoc → force refresh token và retry đúng 1 lần', async () => {
    const getAccessToken = vi.fn(async (forceRefresh?: boolean) => (forceRefresh ? 'tok_new' : 'tok_old'));
    const tokenProvider: AbpTokenProvider = { getAccessToken, clear: vi.fn() };
    const seenAuth: string[] = [];

    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>)['Authorization'];
      seenAuth.push(auth);
      if (auth === 'Bearer tok_old') return jsonRes({ error: { message: 'Unauthorized' } }, 401);
      return jsonRes({ collection: 'members', id: 'm1', data: { ok: true } });
    });

    const adapter = createAbpApiAdapter('https://abp.tuananh.io.vn', { tokenProvider });
    await adapter.setDoc('members', 'm1', { ok: true });
    expect(seenAuth).toEqual(['Bearer tok_old', 'Bearer tok_new']);
    expect(getAccessToken).toHaveBeenCalledWith(true);

    seenAuth.length = 0;
    getAccessToken.mockClear();
    const doc = await adapter.getDoc('members', 'm1');
    expect(doc?.data()).toEqual({ ok: true });
    expect(seenAuth).toEqual(['Bearer tok_old', 'Bearer tok_new']);
    expect(getAccessToken).toHaveBeenCalledWith(true);
  });
});

describe('createAbpApiAdapter — CSRF (cookie fallback)', () => {
  let fetchMock: Mock;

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

  it('PUT gắn RequestVerificationToken từ cookie XSRF-TOKEN có sẵn (không cần prime)', async () => {
    setXsrfCookie('tok_cookie');
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return jsonRes({ collection: 'clan', id: 'u1', data: {} });
    });

    const adapter = createAbpApiAdapter();
    await adapter.setDoc('clan', 'u1', { name: 'Ngô A' });

    expect(calls.length).toBe(1);
    expect(calls[0].init?.method).toBe('PUT');
    expect((calls[0].init?.headers as Record<string, string>)['RequestVerificationToken']).toBe('tok_cookie');
    expect(calls.some((c) => c.url.includes(APP_CONFIG_FRAGMENT))).toBe(false);
  });

  it('Thiếu cookie → lazy prime application-configuration TRƯỚC request ghi, rồi gắn token mới', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).includes(APP_CONFIG_FRAGMENT)) {
        setXsrfCookie('tok_primed');
        return jsonRes({ currentUser: { isAuthenticated: false }, auth: {} });
      }
      return jsonRes({ collection: 'clan', id: 'u1', data: {} });
    });

    const adapter = createAbpApiAdapter();
    await adapter.setDoc('clan', 'u1', { name: 'Ngô A' });

    expect(calls.length).toBe(2);
    expect(calls[0].url).toContain(APP_CONFIG_FRAGMENT);
    expect(calls[1].init?.method).toBe('PUT');
    expect((calls[1].init?.headers as Record<string, string>)['RequestVerificationToken']).toBe('tok_primed');
  });

  it('request GET không gắn token (chỉ request ghi mới cần CSRF)', async () => {
    setXsrfCookie('tok_cookie');
    const adapter = createAbpApiAdapter();
    fetchMock.mockImplementation(async () => jsonRes({ collection: 'clan', id: 'u1', data: { a: 1 } }));
    await adapter.getDoc('clan', 'u1');
    const init = fetchMock.mock.calls[0][1] as RequestInit | undefined;
    const headers = (init?.headers as Record<string, string> | undefined) ?? {};
    expect(headers['RequestVerificationToken']).toBeUndefined();
  });
});

describe('createAbpApiAdapter — writeBatch hoãn HTTP', () => {
  let fetchMock: Mock;

  beforeEach(() => {
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
    setXsrfCookie('tok_cookie');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
  });

  it('set() không gọi HTTP; commit() chạy đúng 5 request đồng thời rồi lấy nốt phần còn lại', async () => {
    const adapter = createAbpApiAdapter();
    const batch = adapter.writeBatch();
    for (let i = 0; i < 7; i += 1) {
      batch.set('clan', `u${i}`, { index: i }, { merge: true });
    }
    expect(fetchMock).not.toHaveBeenCalled();

    let inFlight = 0;
    let maxInFlight = 0;
    let started = 0;
    const resolvers: Array<() => void> = [];
    fetchMock.mockImplementation(async () => {
      started += 1;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise<void>((resolve) => resolvers.push(resolve));
      inFlight -= 1;
      return jsonRes({ collection: 'clan', id: 'x', data: {} });
    });

    const commit = batch.commit();
    await flush();
    expect(started).toBe(5);
    expect(maxInFlight).toBe(5);

    resolvers.slice(0, 3).forEach((resolve) => resolve());
    await flush();
    expect(started).toBe(7);
    expect(maxInFlight).toBe(5);

    resolvers.forEach((resolve) => resolve());
    await commit;
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });

  it('commit() hai lần: lần hai không sinh thêm HTTP (hàng đợi đã rỗng)', async () => {
    const adapter = createAbpApiAdapter();
    const batch = adapter.writeBatch();
    batch.set('clan', 'u1', { a: 1 });
    fetchMock.mockImplementation(async () => jsonRes({ collection: 'clan', id: 'u1', data: {} }));
    await batch.commit();
    await batch.commit();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('createAbpApiAdapter — updateDoc', () => {
  let fetchMock: Mock;

  beforeEach(() => {
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
    setXsrfCookie('tok_cookie');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
  });

  it('doc không tồn tại (404) → throw đúng chuỗi, KHÔNG gọi PUT', async () => {
    fetchMock.mockImplementation(async () => jsonRes(null, 404));
    const adapter = createAbpApiAdapter();
    await expect(adapter.updateDoc('clan', 'ghost', { x: 1 })).rejects.toThrow(
      'updateDoc: document clan/ghost không tồn tại',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]?.method).toBeUndefined();
  });

  it('doc có sẵn → đọc xong rồi PUT merge=true', async () => {
    const adapter = createAbpApiAdapter();
    fetchMock.mockImplementation(async () => jsonRes({ collection: 'clan', id: 'u1', data: { a: 1 } }));
    await adapter.updateDoc('clan', 'u1', { b: 2 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const put = fetchMock.mock.calls[1][1] as RequestInit;
    expect(put.method).toBe('PUT');
    expect(JSON.parse(String(put.body))).toEqual({ data: { b: 2 }, merge: true });
  });
});

describe('createAbpApiAdapter — getDoc chống HTML 200', () => {
  let fetchMock: Mock;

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

  it('200 trả HTML (proxy redirect login) → reject lỗi rõ ràng, không SyntaxError', async () => {
    fetchMock.mockImplementation(async () => htmlRes(200));
    const adapter = createAbpApiAdapter();
    await expect(adapter.getDoc('clan', 'u1')).rejects.toThrow(/không phải JSON/);
  });

  it('404 vẫn trả null (không coi là lỗi)', async () => {
    fetchMock.mockImplementation(async () => jsonRes(null, 404));
    const adapter = createAbpApiAdapter();
    await expect(adapter.getDoc('clan', 'missing')).resolves.toBeNull();
  });

  it('danh sách get() trả HTML → lỗi sạch thay vì SyntaxError', async () => {
    fetchMock.mockImplementation(async () => htmlRes(200));
    const adapter = createAbpApiAdapter();
    await expect(adapter.collection('clan').get()).rejects.toThrow(/không phải JSON/);
  });
});

describe('createAbpApiAdapter — where() + limit()', () => {
  let fetchMock: Mock;

  beforeEach(() => {
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
    setXsrfCookie('tok_cookie');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearXsrfCookie();
    defaultAbpTokenStore.clear();
  });

  it('nhiều where + limit: bỏ maxResultCount trên server, slice SAU khi lọc client', async () => {
    let requestedUrl = '';
    const allItems = [
      { collection: 'c', id: 'a', data: { author_uid: 'me', tag: 'x' } },
      { collection: 'c', id: 'b', data: { author_uid: 'me', tag: 'y' } },
      { collection: 'c', id: 'c', data: { author_uid: 'other', tag: 'x' } },
      { collection: 'c', id: 'd', data: { author_uid: 'me', tag: 'x' } },
    ];
    fetchMock.mockImplementation(async (url: string) => {
      requestedUrl = String(url);
      const params = new URL(requestedUrl, 'http://localhost').searchParams;
      const field = params.get('field');
      const value = params.get('value');
      const items = allItems.filter(
        (dto) => field === null || String((dto.data as Record<string, unknown>)?.[field]) === value,
      );
      return jsonRes({ items });
    });

    const adapter = createAbpApiAdapter();
    const docs = await adapter
      .collection('c')
      .where('author_uid', '==', 'me')
      .where('tag', '==', 'x')
      .limit(2)
      .get();

    expect(requestedUrl).toContain('field=author_uid');
    expect(requestedUrl).not.toContain('maxResultCount');
    expect(docs.map((d) => d.id)).toEqual(['a', 'd']);
  });

  it('một where + limit: vẫn gửi maxResultCount lên server như trước', async () => {
    let requestedUrl = '';
    fetchMock.mockImplementation(async (url: string) => {
      requestedUrl = String(url);
      return jsonRes({ items: [{ collection: 'c', id: 'a', data: { author_uid: 'me' } }] });
    });

    const adapter = createAbpApiAdapter();
    const docs = await adapter.collection('c').where('author_uid', '==', 'me').limit(3).get();

    expect(requestedUrl).toContain('maxResultCount=3');
    expect(docs.map((d) => d.id)).toEqual(['a']);
  });
});
