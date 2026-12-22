/**
 * Integration test: adapter Supabase chạy thậtAgainst Supabase local.
 * Tự SKIP khi chưa cấu hình VITE_SUPABASE_* (vd. CI không có stack local).
 */
import { createClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import type { FirestoreLike } from '../app/contracts';
import { backendConfig, isSupabaseConfigured } from './backendConfig';
import { createSupabaseAdapter } from './supabaseAdapter';

const describeIf = isSupabaseConfigured ? describe : describe.skip;

describeIf('supabaseAdapter (integration — Supabase local)', () => {
  const client = isSupabaseConfigured
    ? createClient(backendConfig.supabaseUrl, backendConfig.supabaseAnonKey)
    : null;
  const adapter: FirestoreLike | null = client ? createSupabaseAdapter(client) : null;
  const COLLECTION = '_adapter_it';

  afterAll(async () => {
    if (client) {
      await client.from('ngotoc_documents').delete().eq('collection', COLLECTION);
    }
  });

  it('setDoc (replace) → getDoc', async () => {
    await adapter!.setDoc(COLLECTION, 'u1', { name: 'Ngô A', generation: 3 });
    const doc = await adapter!.getDoc(COLLECTION, 'u1');
    expect(doc?.id).toBe('u1');
    expect(doc?.data()).toEqual({ name: 'Ngô A', generation: 3 });
  });

  it('setDoc (merge) giữ trường cũ', async () => {
    await adapter!.setDoc(COLLECTION, 'u1', { phone: '0901' }, { merge: true });
    const doc = await adapter!.getDoc(COLLECTION, 'u1');
    expect(doc?.data()).toEqual({ name: 'Ngô A', generation: 3, phone: '0901' });
  });

  it('updateDoc gộp field', async () => {
    await adapter!.updateDoc(COLLECTION, 'u1', { name: 'Ngô Văn A' });
    const doc = await adapter!.getDoc(COLLECTION, 'u1');
    expect(doc?.data()).toMatchObject({ name: 'Ngô Văn A', phone: '0901' });
  });

  it('collection().where().limit().get() lọc trên jsonb', async () => {
    await adapter!.setDoc(COLLECTION, 'u2', { author_uid: 'me', title: 'Bài 2' });
    await adapter!.setDoc(COLLECTION, 'u3', { author_uid: 'other', title: 'Bài 3' });
    const docs = await adapter!.collection(COLLECTION).where('author_uid', '==', 'me').limit(10).get();
    expect(docs.map((d) => d.id)).toEqual(['u2']);
    expect(docs[0].data()).toEqual({ author_uid: 'me', title: 'Bài 2' });
  });

  it('writeBatch set + commit', async () => {
    const batch = adapter!.writeBatch();
    batch.set(COLLECTION, 'b1', { title: 'Batch 1' });
    batch.set(COLLECTION, 'b2', { title: 'Batch 2' });
    await batch.commit();
    const b2 = await adapter!.getDoc(COLLECTION, 'b2');
    expect(b2?.data()).toEqual({ title: 'Batch 2' });
  });

  it('getDoc trả null cho doc không tồn tại', async () => {
    const doc = await adapter!.getDoc(COLLECTION, 'nope');
    expect(doc).toBeNull();
  });
});
