/**
 * Chọn backend đám mây theo cấu hình env:
 * 1. ABP REST API (VITE_API_BASE_URL) — backend MỚI (route /api/app/cloud-document).
 * 2. Supabase local (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY) — fallback ghi thẳng DB.
 * 3. Firebase (VITE_FIREBASE_*) — backend cũ.
 * 4. Không cấu hình → null → app chạy chế độ cục bộ.
 */
import type { FirestoreLike } from '../app/contracts';
import { backendConfig, isAbpApiConfigured, isSupabaseConfigured } from './backendConfig';
import { createFirestoreAdapter, getFirebaseApp, isFirebaseConfigured } from './firebaseApp';

let cached: Promise<FirestoreLike | null> | null = null;

/** True khi có bất kỳ backend đám mây nào được cấu hình (ABP, Supabase hoặc Firebase). */
export function isCloudConfigured(): boolean {
  return isAbpApiConfigured || isSupabaseConfigured || isFirebaseConfigured;
}

/**
 * Thăm dò route CloudDocument của ABP (chỉ gọi khi VITE_API_BASE_URL được cấu hình).
 *
 * Resilience: API ABP đang xây song song, có thể CHƯA deploy — và 404 "route-miss" khó
 * phân biệt với 404 của GetAsync. Quy ước: HTTP 200/401/403 → route TỒN TẠI (200 = đọc được;
 * 401/403 = [Authorize] chặn vì chưa đăng nhập/thiếu quyền) → coi là AVAILABLE;
 * status khác (vd. 404 route-miss, 502 proxy) hoặc lỗi mạng → NOT available → fallback
 * về Supabase/Firebase như trước.
 */
async function probeAbpApiAvailable(): Promise<boolean> {
  try {
    // URL tương đối → same-origin qua dev-proxy, cookie ABP Identity gửi kèm (không CORS).
    const res = await fetch('/api/app/cloud-document?collection=__probe', { credentials: 'include' });
    return res.status === 200 || res.status === 401 || res.status === 403;
  } catch {
    return false;
  }
}

/**
 * Tạo (và cache) adapter cloud theo độ ưu tiên cấu hình.
 * Lỗi khởi tạo/probe → null, không ném — app giữ chế độ cục bộ.
 */
export function createCloudAdapter(): Promise<FirestoreLike | null> {
  if (!cached) {
    cached = (async () => {
      if (isAbpApiConfigured && (await probeAbpApiAvailable())) {
        const { createAbpApiAdapter } = await import('./abpApiAdapter');
        return createAbpApiAdapter();
      }
      if (isSupabaseConfigured) {
        try {
          const { createClient } = await import('@supabase/supabase-js');
          const { createSupabaseAdapter } = await import('./supabaseAdapter');
          const client = createClient(backendConfig.supabaseUrl, backendConfig.supabaseAnonKey);
          return createSupabaseAdapter(client);
        } catch {
          return null;
        }
      }
      if (isFirebaseConfigured) {
        const app = await getFirebaseApp();
        return app ? createFirestoreAdapter(app) : null;
      }
      return null;
    })().catch(() => null);
  }
  return cached;
}
