/**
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

/** Đã cấu hình backend ABP (chỉ dùng cho các tính năng gọi REST/SignalR của BE). */
export const isAbpConfigured: boolean = !!backendConfig.apiBaseUrl;
