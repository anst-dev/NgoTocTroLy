<<<<<<< HEAD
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
=======
# NgoTocTroLy — Ngô Tộc AI

Trợ lý AI dành cho Họ Ngô: Android (Kotlin + Compose) và Web App / PWA (React + Vite,
port 100% tính năng của bản Android).

## Backend

Ứng dụng hỗ trợ 3 chế độ backend (fail-safe — thiếu cấu hình vẫn chạy chế độ cục bộ):

| Ưu tiên | Backend | Cấu hình | Dùng cho |
|---|---|---|---|
| 1 | **ABP + Supabase local** (MỚI) | `API_BASE_URL` + `SUPABASE_URL` + `SUPABASE_ANON_KEY` | Đồng bộ dữ liệu, auth, REST, SignalR |
| 2 | Firebase (cũ) | `VITE_FIREBASE_*` (web) / `google-services.json` (Android) | Firestore, Firebase Auth, Gemini |
| 3 | Cục bộ | (để trống) | Toàn bộ chức năng với dữ liệu mẫu |

### Backend mới: ABP (AbpSupabaseApp) + Supabase self-hosted

Stack chạy cục bộ trên máy dev (repo riêng `abp-supabase`):

- **ABP API**: `http://127.0.0.1:5000` (https `44391`) — REST `/api/app/*`,
  Swagger `/swagger`, SignalR `/signalr-hubs/notifications` (thông báo realtime).
- **Supabase local** (Kong `http://127.0.0.1:54321`): PostgreSQL 17, PostgREST, Auth, Studio `54323`.
- **DB mới của app**: bảng `ngotoc_documents` (collection text, id text, data jsonb) ở schema `public`
  của project Supabase — mô hình document-store giữ nguyên semantics collection/doc của Firestore.
  RLS: policy `ngotoc_dev_all` (permissive — chỉ dành cho dev local).

### Cấu hình

**Web** (`web/`): copy `.env.example` → `.env` rồi điền:

```bash
VITE_API_BASE_URL=http://127.0.0.1:5000
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<lay tu: supabase status -o env>
```

**Android** (root): Secrets Gradle Plugin đọc root `.env` (mặc định từ `.env.example`) → `BuildConfig`.
Lưu ý **emulator truy cập máy host qua `10.0.2.2`**, không phải `127.0.0.1`:

```bash
API_BASE_URL=http://10.0.2.2:5000
SUPABASE_URL=http://10.0.2.2:54321
SUPABASE_ANON_KEY=<anon key>
```

Điểm nối code:

- Web: `src/data/cloudAdapter.ts` chọn adapter theo env (Supabase → Firebase → null);
  `src/data/supabaseAdapter.ts` implement `FirestoreLike` (`app/contracts.ts`) —
  thay backend không đổi tầng domain/UI. Integration test tự skip khi thiếu cấu hình (CI-safe).
- Android: `com.example.data.BackendConfig` expose `BuildConfig` values + `isSupabaseConfigured`.
  (Adapter Supabase cho Android = bước tiếp theo — hiện mới có plumbing config.)

### Tạo bảng DB mới (Supabase local)

```sql
CREATE TABLE IF NOT EXISTS public.ngotoc_documents (
  collection text NOT NULL,
  id text NOT NULL,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection, id)
);
ALTER TABLE public.ngotoc_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY ngotoc_dev_all ON public.ngotoc_documents FOR ALL USING (true) WITH CHECK (true);
```

## Web development

```bash
cd web
npm install
npm run dev        # Vite dev server
npm run typecheck
npm test           # vitest (256+ tests; integration test Supabase tự chạy khi có .env)
```

## Android

Mở bằng Android Studio; `google-services.json` tuỳ chọn (thiếu → WARN, app chạy cục bộ).
>>>>>>> origin/feat/abp-supabase-backend
