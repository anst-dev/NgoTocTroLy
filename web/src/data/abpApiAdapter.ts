/**
 * Adapter ABP REST API → `FirestoreLike` (app service CloudDocument của AbpSupabaseApp).
 *
 * Mỗi "collection" của ứng dụng là một CloudDocument (collection, id, data jsonb) trên backend
 * ABP — giữ nguyên mô hình document của Firestore. SPA gọi SAME-ORIGIN (URL tương đối,
 * credentials: 'include') qua dev-proxy của Vite nên cookie ABP Identity chảy thẳng, không CORS.
 *
 * - GET /api/app/cloud-document?collection&field&value&maxResultCount → { items: [...] }
 * - GET /api/app/cloud-document/{collection}/{id}                    → doc | 404 (không tồn tại)
 * - PUT /api/app/cloud-document/{collection}/{id} body {data, merge}  → ghi (merge do backend lo)
 * - `where(field, '==', value)` → tham số field/value (cặp đầu); các where() còn lại lọc phía client.
 * - `onSnapshot` → polling 10s (API chưa có realtime) — đúng pattern của supabaseAdapter.ts.
 */
import type { DocData, DocSnapshotLike, FirestoreLike, QueryLike, WriteBatchLike } from '../app/contracts';

const POLL_MS = 10_000;

type Filter = { field: string; value: unknown };

/** Dto trả về từ CloudDocument app service. */
interface CloudDocumentDto {
  collection: string;
  id: string;
  data: unknown;
  updatedAt?: string;
}

const toSnapshot = (doc: { id: string; data: unknown }): DocSnapshotLike => ({
  id: doc.id,
  data: () => doc.data as DocData,
});

const filterText = (value: unknown): string => String(value);

/**
 * @param baseUrl tiền tố URL — để trống ('') khi chạy trong SPA (same-origin qua dev-proxy);
 *                test integration truyền tuyệt đối vì Node fetch không biết base URL tương đối.
 */
export function createAbpApiAdapter(baseUrl: string = ''): FirestoreLike {
  const docPath = (collection: string, id: string): string =>
    `/api/app/cloud-document/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`;

  const requestJson = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const res = await fetch(`${baseUrl}${path}`, {
      credentials: 'include',
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers as Record<string, string>) },
    });
    if (!res.ok) {
      throw new Error(`ABP API ${init?.method ?? 'GET'} ${path} → HTTP ${res.status}`);
    }
    try {
      return (await res.json()) as T;
    } catch {
      // res.ok nhưng body không phải JSON (vd. redirect về trang HTML) → lỗi rõ ràng thay vì SyntaxError
      throw new Error(`ABP API ${init?.method ?? 'GET'} ${path} → response không phải JSON (có thể bị redirect về trang login)`);
    }
  };

  const putDoc = async (collection: string, id: string, data: DocData, merge: boolean): Promise<void> => {
    await requestJson<CloudDocumentDto>(docPath(collection, id), {
      method: 'PUT',
      body: JSON.stringify({ data, merge }),
    });
  };

  const makeQuery = (collection: string, filters: Filter[], limitCount?: number): QueryLike => ({
    where: (field, _op, value) => makeQuery(collection, [...filters, { field, value }], limitCount),
    limit: (count) => makeQuery(collection, filters, count),
    get: async () => {
      // API nhận MỘT cặp field/value — cặp đầu đưa lên query params; các where() còn lại lọc tiếp
      // phía client (so sánh text, đúng ngữ nghĩa `data->>field` của adapter Supabase).
      const [primary, ...rest] = filters;
      const query = new URLSearchParams({ collection });
      if (primary) {
        query.set('field', primary.field);
        query.set('value', filterText(primary.value));
      }
      if (limitCount !== undefined) query.set('maxResultCount', String(limitCount));
      const body = await requestJson<{ items?: CloudDocumentDto[] }>(`/api/app/cloud-document?${query.toString()}`);
      let items = body.items ?? [];
      if (rest.length > 0) {
        items = items.filter((dto) => rest.every((f) => String((dto.data as DocData | undefined)?.[f.field]) === filterText(f.value)));
      }
      return items.map(toSnapshot);
    },
    onSnapshot: (cb) => {
      let active = true;
      const poll = async () => {
        try {
          const docs = await makeQuery(collection, filters, limitCount).get();
          if (active) cb(docs, null);
        } catch (err) {
          if (active) cb(null, err);
        }
      };
      void poll();
      const timer = setInterval(() => void poll(), POLL_MS);
      return () => {
        active = false;
        clearInterval(timer);
      };
    },
  });

  return {
    collection: (name) => makeQuery(name, []),

    getDoc: async (collection, id) => {
      const path = docPath(collection, id);
      const res = await fetch(`${baseUrl}${path}`, { credentials: 'include' });
      if (res.status === 404) return null; // GetAsync không thấy doc → null (khớp snap.exists() = false)
      if (!res.ok) throw new Error(`ABP API GET ${path} → HTTP ${res.status}`);
      return toSnapshot((await res.json()) as CloudDocumentDto);
    },

    setDoc: async (collection, id, data, opts) => {
      // merge do backend xử lý qua PUT body {data, merge} — không cần đọc-gộp-ghi như adapter Supabase.
      await putDoc(collection, id, data, opts?.merge === true);
    },

    updateDoc: async (collection, id, fields) => {
      await putDoc(collection, id, fields, true);
    },

    writeBatch: (): WriteBatchLike => {
      const ops: Array<Promise<void>> = [];
      return {
        set: (collection, id, data, opts) => {
          ops.push(putDoc(collection, id, data, opts?.merge === true));
        },
        commit: async () => {
          await Promise.all(ops);
        },
      };
    },
  };
}
