/**
 * Khởi tạo Firebase fail-safe cho Web: đọc cấu hình từ biến môi trường Vite,
 * nạp động SDK (`firebase/app`, `firebase/firestore`) trong try/catch —
 * thiếu cấu hình hoặc lỗi mạng → trả null, ứng dụng vẫn chạy chế độ cục bộ.
 */
import type { FirebaseApp } from 'firebase/app';
import type { Query, QueryDocumentSnapshot, WriteBatch } from 'firebase/firestore';
import type { DocData, DocSnapshotLike, FirestoreLike, QueryLike, WriteBatchLike } from '../app/contracts';

/** Đối tượng cấu hình đọc từ env (giống google-services.json của Android). */
export const firebaseConfig = {
  apiKey: String(import.meta.env.VITE_FIREBASE_API_KEY ?? ''),
  authDomain: String(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? ''),
  projectId: String(import.meta.env.VITE_FIREBASE_PROJECT_ID ?? ''),
  appId: String(import.meta.env.VITE_FIREBASE_APP_ID ?? ''),
  storageBucket: String(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? ''),
  messagingSenderId: String(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? ''),
};

/** Đủ 3 trường tối thiểu (apiKey/projectId/appId) mới coi là đã cấu hình. */
export let isFirebaseConfigured: boolean = !!(
  firebaseConfig.apiKey &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

let appPromise: Promise<FirebaseApp | null> | null = null;

/** Lấy FirebaseApp (cache 1 lần); chưa cấu hình hoặc nạp lỗi → null, không ném. */
export function getFirebaseApp(): Promise<FirebaseApp | null> {
  if (!isFirebaseConfigured) return Promise.resolve(null);
  if (!appPromise) {
    appPromise = import('firebase/app')
      .then((mod) => {
        try {
          return mod.initializeApp(firebaseConfig);
        } catch {
          // initializeApp ném khi đã khởi tạo trước đó → trả lại app sẵn có.
          return mod.getApps()[0] ?? null;
        }
      })
      .catch(() => null);
  }
  return appPromise;
}

/** Bọc Firestore Web SDK thành adapter tối giản khớp `FirestoreLike` (contract). */
export async function createFirestoreAdapter(app: FirebaseApp): Promise<FirestoreLike | null> {
  try {
    const fs = await import('firebase/firestore');
    const db = fs.getFirestore(app);

    const toSnapshot = (doc: QueryDocumentSnapshot): DocSnapshotLike => ({
      id: doc.id,
      data: () => doc.data() as DocData,
    });

    const makeQuery = (q: Query): QueryLike => ({
      where: (field, op, value) => makeQuery(fs.query(q, fs.where(field, op, value))),
      limit: (count) => makeQuery(fs.query(q, fs.limit(count))),
      get: async () => {
        const snap = await fs.getDocs(q);
        return snap.docs.map(toSnapshot);
      },
      onSnapshot: (cb) =>
        fs.onSnapshot(
          q,
          (snap) => cb(snap.docs.map(toSnapshot), null),
          (error) => cb(null, error),
        ),
    });

    const mergeOpts = (opts?: { merge?: boolean }) => ({ merge: opts?.merge === true });

    return {
      collection: (name) => makeQuery(fs.collection(db, name)),
      // Doc không tồn tại → null (khớp !snap.exists() của Kotlin)
      getDoc: async (collection, id) => {
        const snap = await fs.getDoc(fs.doc(db, collection, id));
        return snap.exists() ? { id: snap.id, data: () => snap.data() as DocData } : null;
      },
      setDoc: (collection, id, data, opts) => fs.setDoc(fs.doc(db, collection, id), data, mergeOpts(opts)),
      updateDoc: (collection, id, fields) => fs.updateDoc(fs.doc(db, collection, id), fields),
      writeBatch: () => {
        const batch: WriteBatch = fs.writeBatch(db);
        const wrapped: WriteBatchLike = {
          set: (collection, id, data, opts) => batch.set(fs.doc(db, collection, id), data, mergeOpts(opts)),
          commit: () => batch.commit(),
        };
        return wrapped;
      },
    };
  } catch {
    return null;
  }
}
