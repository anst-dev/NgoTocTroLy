/**
 * Đăng nhập qua backend ABP:
 * - Mặc định (`authMode: 'bearer'`): OpenIddict Bearer token qua POST /connect/token (credentials: 'omit')
 *   → chạy xuyên domain từ Google AI Studio / Cloud Run tới https://abp.tuananh.io.vn mà không bị chặn
 *   third-party cookie hay cross-origin CSRF.
 * - Tùy chọn (`authMode: 'cookie'`): giữ tương thích luồng cookie ABP Identity same-origin qua proxy
 *   (POST /api/account/login kèm CSRF RequestVerificationToken).
 * - Google chưa có ở backend ABP → fail() với chuỗi rõ ràng.
 */
import type { ClanAuthRepository, ClanAuthState, ClanUserRole } from '../app/contracts';
import { createStore } from '../lib/store';
import { fail, ok, type Result } from '../lib/utils';
import {
  createAbpTokenProvider,
  defaultAbpTokenStore,
  type AbpTokenStore,
} from './abpTokenStore';
import { backendConfig } from './backendConfig';

const APP_CONFIG_PATH = '/api/abp/application-configuration?IncludeLocalizationResources=false';
const TOKEN_SCOPE = 'offline_access openid profile email roles AbpSupabaseApp';
const GOOGLE_FAIL_MESSAGE = 'Backend ABP hiện chỉ hỗ trợ đăng nhập bằng tài khoản/mật khẩu.';
const INVALID_CREDS_MESSAGE = 'Sai tài khoản hoặc mật khẩu.';

export interface AbpAuthOptions {
  clientId?: string;
  authMode?: 'bearer' | 'cookie';
  tokenStore?: AbpTokenStore;
}

interface AbpCurrentUserLike {
  isAuthenticated?: boolean;
  id?: string;
  userName?: string;
  name?: string;
  email?: string;
  roles?: string[];
}

interface AbpAppConfigLike {
  currentUser?: AbpCurrentUserLike | null;
  auth?: unknown;
}

interface TokenEndpointResponse {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  error?: unknown;
  error_description?: unknown;
}

/** Đọc cookie XSRF-TOKEN (decodeURIComponent an toàn — giá trị chưa encode → dùng nguyên thô). */
const readXsrfCookie = (): string | null => {
  if (typeof document === 'undefined') return null;
  try {
    const entry = document.cookie.split('; ').find((row) => row.startsWith('XSRF-TOKEN='));
    if (!entry) return null;
    const raw = entry.slice('XSRF-TOKEN='.length);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  } catch {
    return null;
  }
};

/** err.message ?: fallback — đúng pattern messageOf của firebaseAuth.ts. */
const messageOf = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message.trim() !== '' ? err.message : fallback;

const signedOutPatch = (): Partial<ClanAuthState> => ({
  isSignedIn: false,
  uid: null,
  email: null,
  displayName: null,
  role: 'MEMBER',
  isBusy: false,
  errorMessage: null,
});

export function createAbpAuth(baseUrl: string = '', opts?: AbpAuthOptions): ClanAuthRepository {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const authMode = opts?.authMode ?? 'bearer';
  const clientId = opts?.clientId ?? backendConfig.abpClientId;
  const tokenStore = opts?.tokenStore ?? defaultAbpTokenStore;
  const tokenProvider = createAbpTokenProvider(normalizedBase, { clientId, store: tokenStore });

  // isFirebaseConfigured: true → UI cloud login/sync không bị vô hiệu khi chạy backend ABP.
  const store = createStore<ClanAuthState>({
    isFirebaseConfigured: true,
    isSignedIn: false,
    uid: null,
    email: null,
    displayName: null,
    role: 'MEMBER',
    isBusy: false,
    errorMessage: null,
  });

  /** Đọc cookie XSRF-TOKEN sống mỗi lần ghi; thiếu cookie → GET application-configuration để server cấp. */
  const ensureCsrfToken = async (): Promise<string | null> => {
    const current = readXsrfCookie();
    if (current) return current;
    if (typeof document !== 'undefined') {
      try {
        await fetch(`${normalizedBase}${APP_CONFIG_PATH}`, { credentials: 'include' });
      } catch {
        /* prime lỗi mạng → vẫn thử đọc cookie (có thể đã có từ phiên trước) */
      }
    }
    return readXsrfCookie();
  };

  /** POST JSON kèm CSRF header (cookie mode) hoặc omit cookies (bearer mode). */
  const postJson = async (path: string, body: unknown, useCookies: boolean): Promise<Response> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (useCookies) {
      const token = await ensureCsrfToken();
      if (token) headers['RequestVerificationToken'] = token;
    }
    return fetch(`${normalizedBase}${path}`, {
      method: 'POST',
      credentials: useCookies ? 'include' : 'omit',
      headers,
      body: JSON.stringify(body),
    });
  };

  /** Đọc lỗi ABP trả JSON { error: { message } } / { error_description }; không được → fallback. */
  const errorTextOf = async (res: Response, fallback: string): Promise<string> => {
    try {
      const body = (await res.json()) as {
        error?: unknown;
        error_description?: unknown;
        description?: unknown;
      } | null;
      const errObj = typeof body?.error === 'object' && body.error !== null ? (body.error as { message?: unknown }) : null;
      const text = errObj?.message ?? body?.error_description ?? body?.description;
      if (typeof text === 'string' && text.trim() !== '') {
        if (
          body?.error === 'invalid_grant' ||
          text.toLowerCase().includes('invalid username or password')
        ) {
          return INVALID_CREDS_MESSAGE;
        }
        return text;
      }
      if (body?.error === 'invalid_grant') return INVALID_CREDS_MESSAGE;
    } catch {
      /* body không phải JSON → dùng fallback */
    }
    return `${fallback} (HTTP ${res.status})`;
  };

  /**
   * GET application-configuration → status + patch state phiên.
   */
  const fetchSessionConfig = async (
    headers: Record<string, string>,
    credentials: RequestCredentials,
  ): Promise<{ status: number; patch: Partial<ClanAuthState> }> => {
    try {
      const res = await fetch(`${normalizedBase}${APP_CONFIG_PATH}`, { credentials, headers });
      if (!res.ok) return { status: res.status, patch: {} };
      if (!(res.headers.get('content-type') ?? '').includes('application/json')) {
        return { status: res.status, patch: {} };
      }
      const body = (await res.json()) as AbpAppConfigLike | null;
      const user = body?.currentUser;
      if (!user || typeof user !== 'object') return { status: res.status, patch: {} };
      const roles = Array.isArray(user.roles) ? user.roles.map((r) => String(r).toUpperCase()) : [];
      const role: ClanUserRole = roles.includes('ADMIN') || roles.includes('ADMIN_ELDER') ? 'ADMIN_ELDER' : 'MEMBER';
      return {
        status: res.status,
        patch: {
          isSignedIn: Boolean(user.isAuthenticated && user.id),
          uid: user.id ?? null,
          email: user.email ?? null,
          displayName: user.name || user.userName || null,
          role,
          isBusy: false,
          errorMessage: null,
        },
      };
    } catch {
      return { status: 0, patch: {} };
    }
  };

  const refreshCookieSession = async (): Promise<Partial<ClanAuthState>> => {
    const { patch } = await fetchSessionConfig({}, 'include');
    return patch;
  };

  const refreshBearerSession = async (accessToken: string): Promise<{ status: number; patch: Partial<ClanAuthState> }> =>
    fetchSessionConfig({ Authorization: `Bearer ${accessToken}` }, 'omit');

  const signInWithBearer = async (email: string, password: string): Promise<Result<ClanAuthState>> => {
    try {
      store.set({ isBusy: true, errorMessage: null });
      const form = new URLSearchParams({
        grant_type: 'password',
        client_id: clientId,
        username: email.trim(),
        password,
        scope: TOKEN_SCOPE,
      });
      const res = await fetch(`${normalizedBase}/connect/token`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      if (!res.ok) throw new Error(await errorTextOf(res, 'Đăng nhập thất bại.'));
      const body = (await res.json().catch(() => null)) as TokenEndpointResponse | null;
      const accessToken = typeof body?.access_token === 'string' ? body.access_token : '';
      if (!accessToken) throw new Error(INVALID_CREDS_MESSAGE);
      const refreshToken = typeof body?.refresh_token === 'string' ? body.refresh_token : null;
      const expiresInSec = typeof body?.expires_in === 'number' && Number.isFinite(body.expires_in) ? body.expires_in : 3600;
      tokenStore.set({
        accessToken,
        refreshToken,
        expiresAt: Date.now() + expiresInSec * 1000,
      });

      const { patch } = await refreshBearerSession(accessToken);
      if (!patch.isSignedIn) {
        tokenStore.clear();
        throw new Error('Không thể lấy thông tin tài khoản sau khi đăng nhập.');
      }
      store.set(patch);
      return ok(store.get());
    } catch (err) {
      const message = messageOf(err, 'Không thể đăng nhập lúc này.');
      store.set({ isBusy: false, errorMessage: message });
      return fail(message);
    }
  };

  const signInWithCookie = async (email: string, password: string): Promise<Result<ClanAuthState>> => {
    try {
      store.set({ isBusy: true, errorMessage: null });
      const res = await postJson(
        '/api/account/login',
        {
          userNameOrEmailAddress: email.trim(),
          password,
          rememberMe: true,
        },
        true,
      );
      if (!res.ok) throw new Error(await errorTextOf(res, 'Đăng nhập thất bại.'));
      // ABP trả LoginResult { result }: 1 = LoginResultType.Success.
      const body = (await res.json().catch(() => null)) as { result?: number } | null;
      if (body?.result !== 1) throw new Error(INVALID_CREDS_MESSAGE);
      const patch = await refreshCookieSession();
      store.set(patch);
      return ok(store.get());
    } catch (err) {
      const message = messageOf(err, 'Không thể đăng nhập lúc này.');
      store.set({ isBusy: false, errorMessage: message });
      return fail(message);
    }
  };

  const signIn = authMode === 'cookie' ? signInWithCookie : signInWithBearer;

  // Hydrate phiên bất đồng bộ ngay khi tạo.
  if (authMode === 'cookie') {
    void refreshCookieSession().then((patch) => {
      if (Object.keys(patch).length > 0) store.set(patch);
    });
  } else {
    void (async () => {
      const stored = tokenStore.get();
      if (stored) {
        const token = await tokenProvider.getAccessToken();
        if (token) {
          let result = await refreshBearerSession(token);
          if ((result.status === 401 || !result.patch.isSignedIn) && tokenStore.get()?.refreshToken) {
            const refreshed = await tokenProvider.getAccessToken(true);
            if (refreshed) {
              result = await refreshBearerSession(refreshed);
            }
          }
          if (result.patch.isSignedIn) {
            store.set(result.patch);
            return;
          }
          if (result.status === 401 || (result.status === 200 && !result.patch.isSignedIn)) {
            tokenStore.clear();
          }
        }
        return;
      }

      // Same-origin mà chưa có Bearer token → thử hydrate cookie ABP sẵn có (nếu có).
      if (normalizedBase === '') {
        const patch = await refreshCookieSession();
        if (Object.keys(patch).length > 0) store.set(patch);
      }
    })();
  }

  return {
    auth: store,

    signInWithGoogle: () => Promise.resolve(fail(GOOGLE_FAIL_MESSAGE)),

    signInWithEmailPassword: signIn,

    async registerWithEmailPassword(email, password, _displayName) {
      try {
        store.set({ isBusy: true, errorMessage: null });
        const res = await postJson(
          '/api/account/register',
          {
            userName: email.trim(),
            emailAddress: email.trim(),
            password,
            appName: 'MVC',
          },
          authMode === 'cookie',
        );
        if (!res.ok) throw new Error(await errorTextOf(res, 'Không thể tạo tài khoản mới.'));
        // Đăng ký xong ABP không tự cấp phiên → đăng nhập luôn.
        return await signIn(email, password);
      } catch (err) {
        const message = messageOf(err, 'Không thể tạo tài khoản mới.');
        store.set({ isBusy: false, errorMessage: message });
        return fail(message);
      }
    },

    async signOut() {
      if (authMode === 'cookie') {
        try {
          await fetch(`${normalizedBase}/api/account/logout`, { credentials: 'include' });
        } catch {
          /* runCatching — lỗi mạng bỏ qua, vẫn đăng xuất cục bộ */
        }
      } else {
        const current = tokenStore.get();
        tokenStore.clear();
        const tokenToRevoke = current?.refreshToken ?? current?.accessToken;
        if (tokenToRevoke) {
          try {
            const form = new URLSearchParams({ client_id: clientId, token: tokenToRevoke });
            await fetch(`${normalizedBase}/connect/revocat`, {
              method: 'POST',
              credentials: 'omit',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: form.toString(),
            });
          } catch {
            /* runCatching — lỗi mạng bỏ qua, token cục bộ đã xóa */
          }
        }
      }
      store.set(signedOutPatch());
    },

    clearError: () => store.set({ errorMessage: null }),
  };
}
