/**
 * Adapter ABP REST API → `FirestoreLike` (app service CloudDocument của AbpSupabaseApp).
 *
 * Mỗi "collection" của ứng dụng là một CloudDocument (collection, id, data jsonb) trên backend
<<<<<<< HEAD
 * ABP — giữ nguyên mô hình document của Firestore.
 *
 * Xác thực kép:
 * - Cross-origin Bearer mode (ưu tiên khi có token trong tokenStore/tokenProvider): gắn
 *   `Authorization: Bearer <access_token>` với `credentials: 'omit'`, KHÔNG dùng cookie/CSRF.
 *   Khi gặp 401 tự force-refresh token và thử lại đúng 1 lần.
 * - Cookie fallback mode (same-origin qua proxy khi chưa có Bearer token): `credentials: 'include'`
 *   kèm header `RequestVerificationToken` đọc từ cookie `XSRF-TOKEN` (lazy prime khi thiếu).
=======
 * ABP — giữ nguyên mô hình document của Firestore. SPA gọi SAME-ORIGIN (URL tương đối,
 * credentials: 'include') qua dev-proxy của Vite nên cookie ABP Identity chảy thẳng, không CORS.
>>>>>>> origin/feat/abp-supabase-backend
 *
 * - GET /api/app/cloud-document?collection&field&value&maxResultCount → { items: [...] }
 * - GET /api/app/cloud-document/{collection}/{id}                    → doc | 404 (không tồn tại)
 * - PUT /api/app/cloud-document/{collection}/{id} body {data, merge}  → ghi (merge do backend lo)
<<<<<<< HEAD
 * - `where(field, '==', value)` → tham số field/value (cặp đầu); các where() còn lại lọc phía client
 *   (có >1 where() thì bỏ maxResultCount server-side, limit áp sau khi lọc xong).
 * - `onSnapshot` → polling 10s (API chưa có realtime).
 * - writeBatch: set() chỉ đẩy thunk vào hàng đợi; commit() mới thực thi (concurrency 5).
 */
import type { DocData, DocSnapshotLike, FirestoreLike, QueryLike, WriteBatchLike } from '../app/contracts';
import {
  createAbpTokenProvider,
  type AbpTokenProvider,
  type AbpTokenStore,
} from './abpTokenStore';

const POLL_MS = 10_000;
const BATCH_CONCURRENCY = 5;
/** Endpoint anonymous của ABP: cấp cookie CSRF (XSRF-TOKEN) + cấu hình ứng dụng. */
const APP_CONFIG_PATH = '/api/abp/application-configuration?IncludeLocalizationResources=false';
const MUTATING_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);

export interface AbpApiAdapterOptions {
  tokenProvider?: AbpTokenProvider;
  tokenStore?: AbpTokenStore;
}
=======
 * - `where(field, '==', value)` → tham số field/value (cặp đầu); các where() còn lại lọc phía client.
 * - `onSnapshot` → polling 10s (API chưa có realtime) — đúng pattern của supabaseAdapter.ts.
 */
import type { DocData, DocSnapshotLike, FirestoreLike, QueryLike, WriteBatchLike } from '../app/contracts';

const POLL_MS = 10_000;
>>>>>>> origin/feat/abp-supabase-backend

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

<<<<<<< HEAD
/** Đọc cookie theo tên; decodeURIComponent an toàn (giá trị chưa encode → dùng nguyên thô). */
const readCookie = (name: string): string | null => {
  if (typeof document === 'undefined') return null;
  try {
    const entry = document.cookie.split('; ').find((row) => row.startsWith(`${name}=`));
    if (!entry) return null;
    const raw = entry.slice(name.length + 1);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  } catch {
    return null;
  }
};

/** HeadersInit tùy ý (Headers | cặp [k,v] | record) → record phẳng để merge an toàn. */
const toHeaderRecord = (headers: HeadersInit | undefined): Record<string, string> => {
  if (!headers) return {};
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return { ...headers };
};

/** Kiểm tra header có sẵn (so sánh không phân biệt hoa/thường) — caller override là có ưu tiên. */
const hasHeader = (headers: Record<string, string>, name: string): boolean =>
  Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase());

/** Chạy hàng đợi thunk với số worker giới hạn (worker pool, giữ thứ tự lấy việc). */
const runBounded = async (thunks: Array<() => Promise<void>>, limit: number): Promise<void> => {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, thunks.length) }, async () => {
    while (cursor < thunks.length) {
      await thunks[cursor++]();
    }
  });
  await Promise.all(workers);
};

/**
 * @param baseUrl tiền tố URL — để trống ('') khi chạy same-origin qua proxy;
 *                truyền tuyệt đối (VD: https://abp.tuananh.io.vn) khi gọi cross-origin hoặc từ Node test.
 */
export function createAbpApiAdapter(baseUrl: string = '', opts?: AbpApiAdapterOptions): FirestoreLike {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const tokenProvider = opts?.tokenProvider ?? createAbpTokenProvider(normalizedBase, { store: opts?.tokenStore });

  const docPath = (collection: string, id: string): string =>
    `/api/app/cloud-document/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`;

  // Đọc cookie XSRF-TOKEN sống mỗi lần ghi để luôn dùng token mới sau login/rotation; thiếu cookie → prime.
  const ensureCsrfToken = async (): Promise<string | null> => {
    const current = readCookie('XSRF-TOKEN');
    if (current) return current;
    // Chỉ prime trong môi trường có cookie (browser/jsdom); Node thuần bỏ qua.
    if (typeof document !== 'undefined') {
      try {
        await fetch(`${normalizedBase}${APP_CONFIG_PATH}`, { credentials: 'include' });
      } catch {
        /* prime lỗi mạng → vẫn thử đọc cookie (có thể đã có từ phiên trước) */
      }
    }
    return readCookie('XSRF-TOKEN');
  };

  /** Parse JSON an toàn: proxy trả HTML 200 (redirect về trang login) → lỗi rõ ràng thay vì SyntaxError. */
  const parseJson = async <T>(res: Response, label: string): Promise<T> => {
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      throw new Error(`${label} → response không phải JSON (content-type: ${contentType || 'không rõ'}; có thể bị redirect trả trang HTML)`);
=======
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
>>>>>>> origin/feat/abp-supabase-backend
    }
    try {
      return (await res.json()) as T;
    } catch {
<<<<<<< HEAD
      throw new Error(`${label} → body không parse được JSON (có thể là trang HTML)`);
    }
  };

  /**
   * Fetch kèm xác thực:
   * - Có Bearer token → gửi Authorization: Bearer, credentials: 'omit', tự refresh + retry 1 lần khi 401.
   * - Không có Bearer token → fallback cookie same-origin kèm lazy CSRF header cho request ghi.
   */
  const fetchWithAuth = async (path: string, init?: RequestInit): Promise<Response> => {
    const method = (init?.method ?? 'GET').toUpperCase();
    const baseHeaders = toHeaderRecord(init?.headers);
    const token = await tokenProvider.getAccessToken();

    if (token) {
      const bearerHeaders: Record<string, string> = { ...baseHeaders };
      if (!hasHeader(bearerHeaders, 'Authorization')) {
        bearerHeaders['Authorization'] = `Bearer ${token}`;
      }
      const res = await fetch(`${normalizedBase}${path}`, {
        ...init,
        credentials: 'omit',
        headers: bearerHeaders,
      });
      if (res.status === 401) {
        const refreshed = await tokenProvider.getAccessToken(true);
        if (refreshed) {
          const retryHeaders: Record<string, string> = {
            ...baseHeaders,
            Authorization: `Bearer ${refreshed}`,
          };
          return fetch(`${normalizedBase}${path}`, {
            ...init,
            credentials: 'omit',
            headers: retryHeaders,
          });
        }
      }
      return res;
    }

    const cookieHeaders: Record<string, string> = { ...baseHeaders };
    if (MUTATING_METHODS.has(method) && !hasHeader(cookieHeaders, 'RequestVerificationToken')) {
      const csrf = await ensureCsrfToken();
      if (csrf) cookieHeaders['RequestVerificationToken'] = csrf;
    }
    return fetch(`${normalizedBase}${path}`, {
      credentials: 'include',
      ...init,
      headers: cookieHeaders,
    });
  };

  const requestJson = async <T>(path: string, init?: RequestInit): Promise<T> => {
    // method luôn chuẩn hóa hoa — caller truyền 'put'/'Post' vẫn bắt đúng nhánh CSRF.
    const method = (init?.method ?? 'GET').toUpperCase();
    // Merge: mặc định < caller (caller override được Content-Type/header tùy ý mà không vỡ).
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...toHeaderRecord(init?.headers) };
    const res = await fetchWithAuth(path, { ...init, headers });
    if (!res.ok) {
      throw new Error(`ABP API ${method} ${path} → HTTP ${res.status}`);
    }
    return parseJson<T>(res, `ABP API ${method} ${path}`);
  };

=======
      // res.ok nhưng body không phải JSON (vd. redirect về trang HTML) → lỗi rõ ràng thay vì SyntaxError
      throw new Error(`ABP API ${init?.method ?? 'GET'} ${path} → response không phải JSON (có thể bị redirect về trang login)`);
    }
  };

>>>>>>> origin/feat/abp-supabase-backend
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
<<<<<<< HEAD
      // phía client (so sánh text, đúng ngữ nghĩa lọc trên cột jsonb data).
=======
      // phía client (so sánh text, đúng ngữ nghĩa `data->>field` của adapter Supabase).
>>>>>>> origin/feat/abp-supabase-backend
      const [primary, ...rest] = filters;
      const query = new URLSearchParams({ collection });
      if (primary) {
        query.set('field', primary.field);
        query.set('value', filterText(primary.value));
      }
<<<<<<< HEAD
      // Nhiều where(): KHÔNG limit server-side (maxResultCount có thể cắt mất kết quả trước khi
      // lọc client) — limit áp bằng .slice() SAU khi lọc xong.
      if (limitCount !== undefined && rest.length === 0) query.set('maxResultCount', String(limitCount));
      const body = await requestJson<{ items?: CloudDocumentDto[] }>(`/api/app/cloud-document?${query.toString()}`);
      let items = body.items ?? [];
      if (rest.length > 0) {
        items = items.filter((dto) =>
          rest.every((f) => String((dto.data as DocData | undefined)?.[f.field]) === filterText(f.value)),
        );
        if (limitCount !== undefined) items = items.slice(0, limitCount);
=======
      if (limitCount !== undefined) query.set('maxResultCount', String(limitCount));
      const body = await requestJson<{ items?: CloudDocumentDto[] }>(`/api/app/cloud-document?${query.toString()}`);
      let items = body.items ?? [];
      if (rest.length > 0) {
        items = items.filter((dto) => rest.every((f) => String((dto.data as DocData | undefined)?.[f.field]) === filterText(f.value)));
>>>>>>> origin/feat/abp-supabase-backend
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

<<<<<<< HEAD
  /** getDoc dùng chung parseJson: 404 → null; 200-but-HTML → lỗi sạch thay vì SyntaxError. */
  const getDocImpl = async (collection: string, id: string): Promise<DocSnapshotLike | null> => {
    const path = docPath(collection, id);
    const res = await fetchWithAuth(path);
    if (res.status === 404) return null; // GetAsync không thấy doc → null (khớp snap.exists() = false)
    if (!res.ok) throw new Error(`ABP API GET ${path} → HTTP ${res.status}`);
    return toSnapshot(await parseJson<CloudDocumentDto>(res, `ABP API GET ${path}`));
  };

  return {
    collection: (name) => makeQuery(name, []),

    getDoc: getDocImpl,

    setDoc: async (collection, id, data, opts) => {
      // merge do backend xử lý qua PUT body {data, merge} — không cần đọc-gộp-ghi phía client.
=======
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
>>>>>>> origin/feat/abp-supabase-backend
      await putDoc(collection, id, data, opts?.merge === true);
    },

    updateDoc: async (collection, id, fields) => {
<<<<<<< HEAD
      // Đọc trước (khớp ngữ nghĩa updateDoc của Firestore): doc không tồn tại → throw rõ ràng,
      // không upsert lặng lẽ.
      const existing = await getDocImpl(collection, id);
      if (existing === null) {
        throw new Error(`updateDoc: document ${collection}/${id} không tồn tại`);
      }
=======
>>>>>>> origin/feat/abp-supabase-backend
      await putDoc(collection, id, fields, true);
    },

    writeBatch: (): WriteBatchLike => {
<<<<<<< HEAD
      // Hàng đợi THUNK (chưa chạy): set() KHÔNG gọi HTTP — commit() mới thực thi concurrency 5.
      const thunks: Array<() => Promise<void>> = [];
      return {
        set: (collection, id, data, opts) => {
          thunks.push(() => putDoc(collection, id, data, opts?.merge === true));
        },
        commit: async () => {
          const queue = thunks.splice(0); // commit xong rỗng → commit() lần 2 không ghi trùng
          await runBounded(queue, BATCH_CONCURRENCY);
=======
      const ops: Array<Promise<void>> = [];
      return {
        set: (collection, id, data, opts) => {
          ops.push(putDoc(collection, id, data, opts?.merge === true));
        },
        commit: async () => {
          await Promise.all(ops);
>>>>>>> origin/feat/abp-supabase-backend
        },
      };
    },
  };
}
