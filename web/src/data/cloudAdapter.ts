/**
 * Chọn backend đám mây theo cấu hình env:
 * 1. Supabase local (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY) — backend/DB MỚI.
 * 2. Firebase (VITE_FIREBASE_*) — backend cũ.
 * 3. Không cấu hình → null → app chạy chế độ cục bộ.
 */
import type { FirestoreLike } from '../app/contracts';
import { backendConfig, isSupabaseConfigured } from './backendConfig';
import { createFirestoreAdapter, getFirebaseApp, isFirebaseConfigured } from './firebaseApp';

let cached: Promise<FirestoreLike | null> | null = null;

/** True khi có bất kỳ backend đám mây nào được cấu hình (Supabase hoặc Firebase). */
export function isCloudConfigured(): boolean {
  return isSupabaseConfigured || isFirebaseConfigured;
}

/**
 * Tạo (và cache) adapter cloud theo độ ưu tiên cấu hình.
 * Lỗi khởi tạo → null, không ném — app giữ chế độ cục bộ.
 */
export function createCloudAdapter(): Promise<FirestoreLike | null> {
  if (!cached) {
    cached = (async () => {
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
