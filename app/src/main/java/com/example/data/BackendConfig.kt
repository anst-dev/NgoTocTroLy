package com.example.data

/**
 * Cấu hình backend MỚI (ABP + Supabase local) cho Android.
 *
 * Các trường BuildConfig được sinh tự động bởi Secrets Gradle Plugin từ file
 * `.env` (giá trị thật, git-ignored) với mặc định từ `.env.example` (committed).
 * Khi để trống → [isSupabaseConfigured] = false → app giữ chế độ cục bộ /
 * Firebase cũ, đúng triết lý fail-safe sẵn có.
 *
 * Lưu ý emulator Android truy cập máy host qua `10.0.2.2` (không phải 127.0.0.1).
 */
object BackendConfig {

    /** API của backend ABP (AbpSupabaseApp): REST /api/app/*, SignalR. */
    val apiBaseUrl: String = BuildConfig.API_BASE_URL

    /** Supabase local (Kong gateway) — PostgREST + Auth. */
    val supabaseUrl: String = BuildConfig.SUPABASE_URL

    val supabaseAnonKey: String = BuildConfig.SUPABASE_ANON_KEY

    val isSupabaseConfigured: Boolean
        get() = supabaseUrl.isNotBlank() && supabaseAnonKey.isNotBlank()

    val isAbpConfigured: Boolean
        get() = apiBaseUrl.isNotBlank()
}
