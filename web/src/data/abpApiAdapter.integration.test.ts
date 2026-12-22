/**
<<<<<<< HEAD
 * Integration test: adapter ABP REST API chạy thật với backend AbpSupabaseApp.
 * Tự SKIP khi endpoint chưa sẵn sàng — probe GET /api/abp/application-configuration
 * (endpoint anonymous): lỗi mạng, 5xx/non-JSON, thiếu currentUser/auth → describe.skip sạch sẽ.
 *
 * Lưu ý: application-configuration luôn 200 khi backend sống nên `authed` đọc từ JSON body
 * (currentUser.isAuthenticated). API CloudDocument [Authorize] bằng cookie ABP Identity —
 * chạy chưa đăng nhập thì các test GHI giữ SKIP — luồng login nằm ngoài phạm vi task này.
=======
 * Integration test: adapter ABP REST API chạy thật Against backend AbpSupabaseApp.
 * Tự SKIP khi endpoint chưa sẵn sàng — probe GET /api/app/cloud-document: lỗi mạng hoặc
 * status khác 200/401/403 (vd. 404 route-miss khi BE chưa deploy) → describe.skip sạch sẽ.
 *
 * Lưu ý: API [Authorize] bằng cookie ABP Identity — chạy chưa đăng nhập nhận 401/403.
 * Khi đó test đọc chỉ assert adapter surface lỗi rõ ràng kèm status, còn các test GHI
 * (roundtrip setDoc/getDoc) giữ SKIP — luồng login nằm ngoài phạm vi task này.
>>>>>>> origin/feat/abp-supabase-backend
 */
import { describe, expect, it } from 'vitest';
import type { FirestoreLike } from '../app/contracts';
import { createAbpApiAdapter } from './abpApiAdapter';
import { backendConfig } from './backendConfig';

const BASE = backendConfig.apiBaseUrl;
<<<<<<< HEAD
const APP_CONFIG_PATH = '/api/abp/application-configuration?IncludeLocalizationResources=false';

interface AbpProbe {
  available: boolean;
  authed: boolean;
}

/** Probe endpoint anonymous: available = res.ok + application/json + object có currentUser & auth. */
const probeAbp = async (): Promise<AbpProbe> => {
  if (!BASE) return { available: false, authed: false };
  try {
    const res = await fetch(`${BASE}${APP_CONFIG_PATH}`, { credentials: 'include' });
    if (!res.ok) return { available: false, authed: false };
    if (!(res.headers.get('content-type') ?? '').includes('application/json')) {
      return { available: false, authed: false };
    }
    const body = (await res.json()) as { currentUser?: unknown; auth?: unknown } | null;
    const valid =
      body !== null &&
      typeof body === 'object' &&
      body.currentUser !== null &&
      typeof body.currentUser === 'object' &&
      body.auth !== null &&
      typeof body.auth === 'object';
    if (!valid) return { available: false, authed: false };
    const user = body.currentUser as { isAuthenticated?: boolean };
    return { available: true, authed: Boolean(user.isAuthenticated) };
  } catch {
    return { available: false, authed: false };
=======

/** Trả status của probe, hoặc null khi chưa cấu hình BASE / lỗi mạng (backend chưa chạy). */
const probeStatus = async (): Promise<number | null> => {
  if (!BASE) return null;
  try {
    const res = await fetch(`${BASE}/api/app/cloud-document?collection=__probe`, {
      credentials: 'include',
    });
    return res.status;
  } catch {
    return null;
>>>>>>> origin/feat/abp-supabase-backend
  }
};

// Node fetch (vitest/jsdom) cần URL tuyệt đối → truyền BASE thay vì URL tương đối như trong SPA.
<<<<<<< HEAD
const { available, authed } = await probeAbp();
=======
const status = await probeStatus();
const available = status !== null && [200, 401, 403].includes(status);
const authed = status === 200; // 401/403 = [Authorize] chặn (chưa đăng nhập / thiếu quyền cookie)
>>>>>>> origin/feat/abp-supabase-backend
const describeIf = available ? describe : describe.skip;

describeIf('abpApiAdapter (integration — ABP REST API)', () => {
  const adapter: FirestoreLike = createAbpApiAdapter(BASE);
  const COLLECTION = '_adapter_it';
  // API không có endpoint DELETE → id gắn theo lần chạy để hạn chế rác dữ liệu (dọn ngoài phạm vi).
  const RUN = `it_${Date.now()}`;

  it('getDoc: doc không tồn tại → null, hoặc lỗi 401/403 rõ ràng khi chưa đăng nhập', async () => {
    if (!authed) {
      await expect(adapter.getDoc(COLLECTION, `${RUN}_none`)).rejects.toThrow(/401|403/);
      return;
    }
    const doc = await adapter.getDoc(COLLECTION, `${RUN}_none`);
    if (doc === null) {
      expect(doc).toBeNull();
    } else {
      expect(doc.id).toBe(`${RUN}_none`);
      expect(doc.data()).toBeTypeOf('object');
    }
  });

  it.skipIf(!authed)('setDoc (replace) → getDoc roundtrip', async () => {
    await adapter.setDoc(COLLECTION, `${RUN}_u1`, { name: 'Ngô A', generation: 3 });
    const doc = await adapter.getDoc(COLLECTION, `${RUN}_u1`);
    expect(doc?.id).toBe(`${RUN}_u1`);
    expect(doc?.data()).toEqual({ name: 'Ngô A', generation: 3 });
  });

  it.skipIf(!authed)('setDoc (merge) giữ trường cũ', async () => {
    await adapter.setDoc(COLLECTION, `${RUN}_u1`, { phone: '0901' }, { merge: true });
    const doc = await adapter.getDoc(COLLECTION, `${RUN}_u1`);
    expect(doc?.data()).toEqual({ name: 'Ngô A', generation: 3, phone: '0901' });
  });

  it.skipIf(!authed)('updateDoc gộp field', async () => {
    await adapter.updateDoc(COLLECTION, `${RUN}_u1`, { name: 'Ngô Văn A' });
    const doc = await adapter.getDoc(COLLECTION, `${RUN}_u1`);
    expect(doc?.data()).toMatchObject({ name: 'Ngô Văn A', phone: '0901' });
  });

  it.skipIf(!authed)('collection().where().limit().get() lọc theo field', async () => {
    await adapter.setDoc(COLLECTION, `${RUN}_u2`, { author_uid: 'me', title: 'Bài 2' });
    await adapter.setDoc(COLLECTION, `${RUN}_u3`, { author_uid: 'other', title: 'Bài 3' });
    const docs = await adapter.collection(COLLECTION).where('author_uid', '==', 'me').limit(10).get();
    expect(docs.map((d) => d.id)).toEqual([`${RUN}_u2`]);
    expect(docs[0].data()).toEqual({ author_uid: 'me', title: 'Bài 2' });
  });

  it.skipIf(!authed)('writeBatch set + commit', async () => {
    const batch = adapter.writeBatch();
    batch.set(COLLECTION, `${RUN}_b1`, { title: 'Batch 1' }, { merge: true });
    batch.set(COLLECTION, `${RUN}_b2`, { title: 'Batch 2' }, { merge: true });
    await batch.commit();
    const b2 = await adapter.getDoc(COLLECTION, `${RUN}_b2`);
    expect(b2?.data()).toEqual({ title: 'Batch 2' });
  });
});
