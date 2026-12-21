/**
 * Lưu trữ & tự làm mới OpenIddict Bearer Token cho chế độ cross-origin (Google AI Studio / Cloud Run / PWA).
 *
 * - Giữ token trong bộ nhớ và đồng bộ localStorage (bọc try/catch để không vỡ khi iframe chặn storage).
 * - Single-flight refresh: nhiều request 401 hoặc token sắp hết hạn cùng lúc chỉ gửi 1 POST /connect/token.
 */
import { DEFAULT_ABP_CLIENT_ID } from './backendConfig';

export const DEFAULT_ABP_TOKEN_STORAGE_KEY = 'ngotoc.abp.tokens.v1';
const DEFAULT_EXPIRY_SKEW_MS = 60_000;

export interface AbpTokenSet {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

export interface AbpTokenStore {
  get(): AbpTokenSet | null;
  set(tokens: AbpTokenSet): void;
  clear(): void;
  isExpiringSoon(skewMs?: number): boolean;
}

export interface AbpTokenProvider {
  getAccessToken(forceRefresh?: boolean): Promise<string | null>;
  clear(): void;
}

const isValidTokenSet = (value: unknown): value is AbpTokenSet => {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.accessToken === 'string' &&
    candidate.accessToken.length > 0 &&
    (candidate.refreshToken === null || typeof candidate.refreshToken === 'string') &&
    typeof candidate.expiresAt === 'number' &&
    Number.isFinite(candidate.expiresAt)
  );
};

export function createAbpTokenStore(storageKey: string | null = DEFAULT_ABP_TOKEN_STORAGE_KEY): AbpTokenStore {
  let memory: AbpTokenSet | null = null;
  let loadedFromStorage = false;

  const readStorage = (): AbpTokenSet | null => {
    if (!storageKey || typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return isValidTokenSet(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  const writeStorage = (tokens: AbpTokenSet | null): void => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      if (tokens === null) {
        window.localStorage.removeItem(storageKey);
      } else {
        window.localStorage.setItem(storageKey, JSON.stringify(tokens));
      }
    } catch {
      /* iframe hạn chế localStorage → vẫn giữ trong memory */
    }
  };

  const get = (): AbpTokenSet | null => {
    if (!loadedFromStorage) {
      loadedFromStorage = true;
      memory = readStorage();
    }
    return memory;
  };

  return {
    get,
    set(tokens) {
      loadedFromStorage = true;
      memory = { ...tokens };
      writeStorage(memory);
    },
    clear() {
      loadedFromStorage = true;
      memory = null;
      writeStorage(null);
    },
    isExpiringSoon(skewMs = DEFAULT_EXPIRY_SKEW_MS) {
      const current = get();
      if (!current) return true;
      return current.expiresAt - Date.now() <= skewMs;
    },
  };
}

export const defaultAbpTokenStore: AbpTokenStore = createAbpTokenStore();

export function createAbpTokenProvider(
  baseUrl: string,
  opts?: { clientId?: string; store?: AbpTokenStore },
): AbpTokenProvider {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const clientId = opts?.clientId ?? DEFAULT_ABP_CLIENT_ID;
  const store = opts?.store ?? defaultAbpTokenStore;
  let inFlightRefresh: Promise<string | null> | null = null;

  const refresh = async (refreshToken: string): Promise<string | null> => {
    if (inFlightRefresh) return inFlightRefresh;
    inFlightRefresh = (async () => {
      try {
        const body = new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: clientId,
          refresh_token: refreshToken,
        });
        const res = await fetch(`${normalizedBase}/connect/token`, {
          method: 'POST',
          credentials: 'omit',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        });
        if (!res.ok) {
          if (res.status === 400 || res.status === 401) {
            store.clear();
          }
          return null;
        }
        const json = (await res.json()) as {
          access_token?: unknown;
          refresh_token?: unknown;
          expires_in?: unknown;
        } | null;
        const accessToken = typeof json?.access_token === 'string' ? json.access_token : '';
        if (!accessToken) {
          store.clear();
          return null;
        }
        const nextRefresh = typeof json?.refresh_token === 'string' ? json.refresh_token : refreshToken;
        const expiresInSec = typeof json?.expires_in === 'number' && Number.isFinite(json.expires_in) ? json.expires_in : 3600;
        store.set({
          accessToken,
          refreshToken: nextRefresh,
          expiresAt: Date.now() + expiresInSec * 1000,
        });
        return accessToken;
      } catch {
        return null;
      } finally {
        inFlightRefresh = null;
      }
    })();
    return inFlightRefresh;
  };

  return {
    async getAccessToken(forceRefresh = false): Promise<string | null> {
      const current = store.get();
      if (!current) return null;

      if (!forceRefresh && !store.isExpiringSoon()) {
        return current.accessToken;
      }

      if (current.refreshToken) {
        const refreshed = await refresh(current.refreshToken);
        if (refreshed) return refreshed;
        if (!forceRefresh && current.expiresAt > Date.now()) {
          return current.accessToken;
        }
        return null;
      }

      if (forceRefresh || current.expiresAt <= Date.now()) {
        store.clear();
        return null;
      }

      return current.accessToken;
    },

    clear() {
      store.clear();
    },
  };
}
