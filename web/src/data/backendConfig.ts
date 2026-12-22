/**
<<<<<<< HEAD
 * Cấu hình backend duy nhất của Web — ABP REST API (AbpSupabaseApp).
 *
 * - VITE_API_BASE_URL: API của backend ABP — OpenIddict /connect/token, REST /api/app/* + /api/abp/*,
 *   SignalR /signalr-hubs/notifications.
 * - Khi đưa source `web/` lên Google AI Studio mà không có file `.env` (biến là undefined), mặc định
 *   kết nối tới backend VPS công khai `https://abp.tuananh.io.vn`.
 * - Để tắt hoàn toàn cloud (chạy chế độ cục bộ): đặt `VITE_API_BASE_URL=` (rỗng) hoặc `'off'` / `'none'`.
 * - Để dùng same-origin proxy: đặt `VITE_API_BASE_URL=/` hoặc `'same-origin'`, hoặc trỏ đúng origin hiện tại.
 *
 * Kiến trúc 3 tầng NGHIÊM NGỘT: Web → ABP Backend → Postgres DB. Web KHÔNG bao giờ nối thẳng DB.
 */

export const DEFAULT_API_BASE_URL = 'https://abp.tuananh.io.vn';
export const DEFAULT_ABP_CLIENT_ID = 'AbpSupabaseApp_App';

const DISABLED_VALUES = new Set(['', 'off', 'none', 'false', 'local']);
const RUNTIME_OVERRIDE_STORAGE_KEY = 'ngotoc.apiBaseUrl';

const isLoopbackHost = (hostname: string): boolean =>
  hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

const readRawEnvUrl = (): string => {
  if (typeof window !== 'undefined') {
    const winOverride = (window as { __NGOTOC_API_BASE_URL__?: unknown }).__NGOTOC_API_BASE_URL__;
    if (typeof winOverride === 'string') return winOverride;
    try {
      const stored = window.localStorage.getItem(RUNTIME_OVERRIDE_STORAGE_KEY);
      if (stored !== null) return stored;
    } catch {
      /* iframe hạn chế localStorage → bỏ qua */
    }
  }
  const envUrl: unknown = import.meta.env.VITE_API_BASE_URL;
  return envUrl === undefined ? DEFAULT_API_BASE_URL : String(envUrl);
};

const getCurrentOrigin = (): string | undefined =>
  typeof window !== 'undefined' && window.location?.origin ? window.location.origin : undefined;

const isCloudDisabled = (raw: string): boolean => DISABLED_VALUES.has(raw.trim().toLowerCase());

/**
 * Chuẩn hóa base URL gọi API ABP:
 * - `'/'` hoặc `'same-origin'` → `''` (URL tương đối, đi qua proxy cùng domain).
 * - Trùng origin hiện tại → `''` (same-origin).
 * - An toàn: trang HTTPS công khai không bao giờ gọi `http://localhost` / `http://127.0.0.1` của máy khách → `''`.
 * - Còn lại → URL tuyệt đối đã bỏ dấu `/` cuối.
 */
export function resolveApiBaseUrl(rawUrl?: string, currentOrigin?: string): string {
  const raw = (rawUrl !== undefined ? rawUrl : readRawEnvUrl()).trim();
  const normalizedLower = raw.toLowerCase();
  if (isCloudDisabled(raw) || raw === '/' || normalizedLower === 'same-origin') {
    return '';
  }

  const trimmed = raw.replace(/\/+$/, '');
  const origin = currentOrigin !== undefined ? currentOrigin : getCurrentOrigin();

  try {
    const targetUri = new URL(trimmed);
    if (origin) {
      const currentUri = new URL(origin);
      // Trang HTTPS công khai không nên trỏ vào http://localhost / 127.0.0.1 của người dùng cuối.
      if (
        currentUri.protocol === 'https:' &&
        !isLoopbackHost(currentUri.hostname) &&
        targetUri.protocol === 'http:' &&
        isLoopbackHost(targetUri.hostname)
      ) {
        return '';
      }
      if (targetUri.origin.toLowerCase() === currentUri.origin.toLowerCase()) {
        return '';
      }
    }
  } catch {
    /* URL tương đối/tùy chỉnh không parse được thành URL tuyệt đối → giữ nguyên bản đã trim */
  }

  return trimmed;
}

const rawApiBaseUrl = readRawEnvUrl();

export const backendConfig = {
  apiBaseUrl: resolveApiBaseUrl(rawApiBaseUrl),
  rawApiBaseUrl,
  abpClientId: String(import.meta.env.VITE_ABP_CLIENT_ID || DEFAULT_ABP_CLIENT_ID),
};

/** Đã cấu hình backend ABP (gồm cả same-origin `'/'`) → cloudSync dùng createAbpApiAdapter(). */
export const isAbpApiConfigured: boolean = !isCloudDisabled(rawApiBaseUrl);
=======
 * Cấu hình backend mới (ABP + Supabase local) đọc từ biến môi trường Vite.
 *
 * - VITE_API_BASE_URL:      API của backend ABP (AbpSupabaseApp) — Swagger /swagger,
 *                           REST /api/app/*, SignalR /signalr-hubs/notifications.
 * - VITE_SUPABASE_URL:      Supabase local (Kong gateway) — PostgREST + Auth + Realtime.
 * - VITE_SUPABASE_ANON_KEY: anon key của Supabase local (supabase status -o env).
 *
 * Thiếu cấu hình Supabase → app tự fallback về Firebase (nếu có) hoặc chế độ cục bộ,
 * đúng triết lý fail-safe của ứng dụng.
 */
export const backendConfig = {
  apiBaseUrl: String(import.meta.env.VITE_API_BASE_URL ?? ''),
  supabaseUrl: String(import.meta.env.VITE_SUPABASE_URL ?? ''),
  supabaseAnonKey: String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''),
};

/** Đủ URL + key mới coi là đã cấu hình Supabase. */
export const isSupabaseConfigured: boolean = !!(
  backendConfig.supabaseUrl &&
  backendConfig.supabaseAnonKey
);

/** Đã cấu hình backend ABP → cloudAdapter probe /api/app/cloud-document rồi mới chọn adapter ABP. */
export const isAbpApiConfigured: boolean = !!backendConfig.apiBaseUrl;
>>>>>>> origin/feat/abp-supabase-backend
