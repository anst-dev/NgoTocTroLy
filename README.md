# Ngô Tộc Trợ Lý (NgoTocTroLy)

Trợ lý Gia phả & Lịch sử Họ Ngô: app Android (Kotlin/Compose) + Web App / PWA (React + Vite).

## Kiến trúc backend — 3 tầng nghiêm ngặt

```
Web App (React/PWA)  ─┐
                      ├─►  ABP Backend (AbpSupabaseApp)  ─►  Postgres DB
Android (Kotlin)      ─┘        REST /api/app/*, /api/abp/*
```

- Client (Web/Android) **không bao giờ nối thẳng DB** — không có khóa Supabase/Postgres trong
  client, không có fallback Firestore/Supabase trực tiếp cho dữ liệu clan.
- Mọi thao tác đám mây (đăng nhập, CloudDocument, đồng bộ) đi qua **REST API + OpenIddict của backend ABP**:
  - Cross-origin (Google AI Studio / Cloud Run): xác thực **Bearer token** qua `POST /connect/token` (`credentials: 'omit'`, tự refresh token) — không bị chặn bởi third-party cookie hay cross-origin CSRF.
  - Same-origin (proxy Vite / Cloudflare): tương thích ngược cookie phiên ABP Identity + CSRF `XSRF-TOKEN`.
- Cấu hình duy nhất cần thiết:
  - Web (Google AI Studio / production): `web/.env.production` → `VITE_API_BASE_URL=https://abp.tuananh.io.vn` (mặc định khi không có `.env`)
  - Web (dev cục bộ): `web/.env` → `VITE_API_BASE_URL=http://127.0.0.1:5000`
  - Web (chạy offline/cục bộ hoàn toàn): đặt `VITE_API_BASE_URL=` (rỗng) hoặc `off`
  - Android: `.env` → `API_BASE_URL=http://10.0.2.2:5000` (nạp vào `BuildConfig.API_BASE_URL`,
    đọc bởi `app/src/main/java/com/example/data/BackendConfig.kt`)
- Thiếu backend hoặc đặt `VITE_API_BASE_URL=` → client tự chạy **chế độ cục bộ** (dữ liệu mẫu, AI mẫu) — fail-safe như cũ.
- Gemini AI qua Firebase chỉ dùng cho AI (chat), không dùng cho dữ liệu clan.
