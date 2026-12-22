package com.example.data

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
}
