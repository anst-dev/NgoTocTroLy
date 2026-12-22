/**
 * Adapter Supabase → `FirestoreLike` (document-store trên Postgres).
 *
 * Mỗi "collection" của ứng dụng map vào bảng `ngotoc_documents`
 * (collection text, id text, data jsonb) — giữ nguyên mô hình document
 * của Firestore mà không phải thiết kế lại schema. Bảng nằm ở schema `public`
 * của project Supabase local để PostgREST (Kong /rest/v1) truy cập được.
 *
 * - `where(field, '==', value)` → lọc trên `data->>field` (so sánh text).
 * - `onSnapshot` → polling (Supabase local đang tắt realtime) — giữ đúng
 *   chữ ký callback của contract.
 * - `setDoc(merge)` / `updateDoc` → đọc-gộp-ghi (jsonb) rồi upsert.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DocData, DocSnapshotLike, FirestoreLike, QueryLike, WriteBatchLike } from '../app/contracts';

const TABLE = 'ngotoc_documents';
const POLL_MS = 10_000;

type Filter = { field: string; value: unknown };

const toSnapshot = (row: { id: string; data: unknown }): DocSnapshotLike => ({
  id: row.id,
  data: () => row.data as DocData,
});

const filterText = (value: unknown): string => String(value);

export function createSupabaseAdapter(client: SupabaseClient): FirestoreLike {
  const makeQuery = (collection: string, filters: Filter[], limitCount?: number): QueryLike => ({
    where: (field, _op, value) => makeQuery(collection, [...filters, { field, value }], limitCount),
    limit: (count) => makeQuery(collection, filters, count),
    get: async () => {
      let q = client.from(TABLE).select('id,data').eq('collection', collection);
      for (const f of filters) {
        q = q.eq(`data->>${f.field}`, filterText(f.value));
      }
      if (limitCount !== undefined) q = q.limit(limitCount);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).map((row) => toSnapshot(row as { id: string; data: unknown }));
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

  const readDoc = async (collection: string, id: string): Promise<DocData | null> => {
    const { data, error } = await client
      .from(TABLE)
      .select('data')
      .eq('collection', collection)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? (data.data as DocData) : null;
  };

  const upsertDoc = async (collection: string, id: string, data: DocData): Promise<void> => {
    const { error } = await client.from(TABLE).upsert(
      { collection, id, data, updated_at: new Date().toISOString() },
      { onConflict: 'collection,id' },
    );
    if (error) throw error;
  };

  return {
    collection: (name) => makeQuery(name, []),

    getDoc: async (collection, id) => {
      const data = await readDoc(collection, id);
      return data === null ? null : { id, data: () => data };
    },

    setDoc: async (collection, id, data, opts) => {
      if (opts?.merge === true) {
        const existing = await readDoc(collection, id);
        await upsertDoc(collection, id, { ...(existing ?? {}), ...data });
      } else {
        await upsertDoc(collection, id, data);
      }
    },

    updateDoc: async (collection, id, fields) => {
      const existing = await readDoc(collection, id);
      if (existing === null) {
        throw new Error(`updateDoc: document ${collection}/${id} không tồn tại`);
      }
      await upsertDoc(collection, id, { ...existing, ...fields });
    },

    writeBatch: (): WriteBatchLike => {
      const ops: Array<Promise<void>> = [];
      return {
        set: (collection, id, data) => {
          // Batch set = ghi thay thế (không merge) — giống semantics batch.set của Firestore.
          ops.push(upsertDoc(collection, id, data));
        },
        commit: async () => {
          await Promise.all(ops);
        },
      };
    },
  };
}
