package com.example.data

<<<<<<< HEAD
import com.example.BuildConfig

/**
 * Cấu hình backend duy nhất của Android — ABP REST API.
 *
 * Kiến trúc 3 tầng NGHIÊM NGỘT: Android → ABP Backend → Postgres DB.
 * Android KHÔNG bao giờ nối thẳng DB (không Supabase, không Firestore cho dữ liệu clan);
 * mọi thao tác đám mây đi qua REST API của backend ABP.
 *
 * Giá trị nạp từ BuildConfig.API_BASE_URL — Secrets Gradle Plugin đọc khóa `API_BASE_URL`
 * từ file .env (hoặc .env.example mặc định) của thư mục gốc dự án.
 */
object BackendConfig {
    /** URL gốc của backend ABP (vd. http://10.0.2.2:5000); rỗng → chưa cấu hình, chạy cục bộ. */
    val apiBaseUrl: String = BuildConfig.API_BASE_URL

    /** Đã cấu hình backend ABP → bật đăng nhập / đồng bộ đám mây qua REST API. */
    val isAbpConfigured: Boolean = apiBaseUrl.isNotBlank()
=======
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
>>>>>>> origin/feat/abp-supabase-backend
}
