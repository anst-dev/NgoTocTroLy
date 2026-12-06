/**
 * Test ClanAuthRepository: NoOp (3 chuỗi Kotlin) + Firebase (users/{uid} sync role, lỗi Google, đăng xuất).
 */
import { describe, expect, it, vi } from 'vitest';
import type { DocData, DocSnapshotLike, FirestoreLike, QueryLike } from '../app/contracts';
import { createFirebaseAuth, createNoOpAuth, type WebAuthLike, type WebUserLike } from './firebaseAuth';

// ───────────────────────── Fake WebAuthLike / FirestoreLike ─────────────────────────

function makeFakeAuth() {
  let currentUser: WebUserLike | null = null;
  let listener: ((user: WebUserLike | null) => void) | null = null;
  const signOutSpy = vi.fn(async (): Promise<void> => {
    currentUser = null;
  });
  const auth: WebAuthLike = {
    get currentUser() {
      return currentUser;
    },
    onAuthStateChanged: (cb) => {
      listener = cb;
      return () => {
        listener = null;
      };
    },
    signInWithEmailAndPassword: async (email) => {
      const user: WebUserLike = { uid: 'u_x', email, displayName: null };
      currentUser = user;
      return user;
    },
    createUserWithEmailAndPassword: async (email) => {
      const user: WebUserLike = { uid: 'u_new', email, displayName: null };
      currentUser = user;
      return user;
    },
    signOut: signOutSpy,
  };
  return { auth, signOutSpy, getListener: () => listener };
}

function makeUserFirestore(initialUsers: DocSnapshotLike[] = []) {
  const holder: { users: DocSnapshotLike[] } = { users: initialUsers };
  const setCalls: Array<{ collection: string; id: string; data: DocData; merge: boolean }> = [];
  const fakeQuery = (): QueryLike => ({
    where: () => fakeQuery(),
    limit: () => fakeQuery(),
    get: async () => holder.users,
    onSnapshot: () => () => undefined,
  });
  const firestore: FirestoreLike = {
    collection: () => fakeQuery(),
    getDoc: async (collection, id) => (collection === 'users' ? holder.users.find((u) => u.id === id) ?? null : null),
    setDoc: async (collection, id, data, opts) => {
      setCalls.push({ collection, id, data: { ...data }, merge: opts?.merge === true });
    },
    updateDoc: async () => undefined,
    writeBatch: () => {
      throw new Error('Không dùng trong test auth');
    },
  };
  return { firestore, setCalls, setUsers: (users: DocSnapshotLike[]) => (holder.users = users) };
}

// ───────────────────────── Test ─────────────────────────

describe('createNoOpAuth', () => {
  it('3 hàm đăng nhập đều fail đúng chuỗi Kotlin; role mặc định ADMIN_ELDER', async () => {
    const repo = createNoOpAuth();
    expect(repo.auth.get()).toMatchObject({
      isFirebaseConfigured: false,
      isSignedIn: false,
      role: 'ADMIN_ELDER',
      isBusy: false,
      errorMessage: null,
    });

    const expected = { ok: false, error: 'Chưa cấu hình google-services.json cho Firebase.' };
    expect(await repo.signInWithGoogle()).toEqual(expected);
    expect(await repo.signInWithEmailPassword('ngoa@example.com', 'matkhau')).toEqual(expected);
    expect(await repo.registerWithEmailPassword('ngoa@example.com', 'matkhau', 'Ngô A')).toEqual(expected);

    await repo.signOut();
    repo.clearError();
    expect(repo.auth.get().errorMessage).toBeNull();
  });
});

describe('createFirebaseAuth', () => {
  it('không có cấu hình (không inject deps) → hành xử như NoOp', async () => {
    const repo = createFirebaseAuth();
    expect(await repo.signInWithEmailPassword('ngoa@example.com', 'mk')).toEqual({
      ok: false,
      error: 'Chưa cấu hình google-services.json cho Firebase.',
    });
    expect(repo.auth.get().isSignedIn).toBe(false);
  });

  it('signIn lần đầu tạo users/{uid} role MEMBER + display_name từ email; lần sau giữ role ADMIN_ELDER + merge updated_at', async () => {
    const fakeAuth = makeFakeAuth();
    const fakeFs = makeUserFirestore([]); // users/{uid} chưa có
    const repo = createFirebaseAuth({ auth: fakeAuth.auth, firestore: fakeFs.firestore });

    const result = await repo.signInWithEmailPassword('van@example.com', 'matkhau');
    expect(result.ok).toBe(true);
    expect(fakeFs.setCalls.length).toBe(1);
    const created = fakeFs.setCalls[0];
    expect(created.collection).toBe('users');
    expect(created.id).toBe('u_x');
    expect(created.merge).toBe(false);
    expect(created.data['uid']).toBe('u_x');
    expect(created.data['email']).toBe('van@example.com');
    expect(created.data['display_name']).toBe('van'); // fallback từ email trước "@"
    expect(created.data['role']).toBe('MEMBER');
    expect(created.data['linked_member_id']).toBe('');
    expect(typeof created.data['updated_at']).toBe('number');
    expect(repo.auth.get()).toMatchObject({ isSignedIn: true, uid: 'u_x', role: 'MEMBER', displayName: 'van' });

    // Lần sau: doc có sẵn role ADMIN_ELDER → giữ nguyên role, merge display_name cũ + updated_at
    fakeFs.setCalls.length = 0;
    fakeFs.setUsers([{ id: 'u_x', data: () => ({ uid: 'u_x', role: 'ADMIN_ELDER', display_name: 'Cụ Bô lão' }) }]);
    const again = await repo.signInWithEmailPassword('van@example.com', 'matkhau');
    expect(again.ok).toBe(true);
    expect(fakeFs.setCalls.length).toBe(1);
    expect(fakeFs.setCalls[0].merge).toBe(true);
    expect(fakeFs.setCalls[0].data).toEqual({ display_name: 'Cụ Bô lão', updated_at: expect.any(Number) });
    expect(repo.auth.get()).toMatchObject({ role: 'ADMIN_ELDER', isSignedIn: true });

    // Đăng ký: display_name dùng tên người dùng nhập (fallbackDisplayName)
    fakeFs.setCalls.length = 0;
    fakeFs.setUsers([]);
    const registered = await repo.registerWithEmailPassword('hoa@example.com', 'mk', 'Ngô Thị Hòa');
    expect(registered.ok).toBe(true);
    expect(fakeFs.setCalls[0].id).toBe('u_new');
    expect(fakeFs.setCalls[0].data['display_name']).toBe('Ngô Thị Hòa');
    expect(repo.auth.get().displayName).toBe('Ngô Thị Hòa');
  });

  it('googleSignIn ném lỗi → errorMessage đúng chuỗi Kotlin, isBusy false', async () => {
    const fakeAuth = makeFakeAuth();
    const fakeFs = makeUserFirestore([]);
    const repo = createFirebaseAuth({
      auth: fakeAuth.auth,
      firestore: fakeFs.firestore,
      googleSignIn: () => Promise.reject('user-cancelled'),
    });

    const result = await repo.signInWithGoogle();
    expect(result).toEqual({ ok: false, error: 'Không thể đăng nhập Google lúc này.' });
    expect(repo.auth.get()).toMatchObject({
      isBusy: false,
      isSignedIn: false,
      errorMessage: 'Không thể đăng nhập Google lúc này.',
    });
  });

  it('signOut → isSignedIn false, reset uid/role và gọi auth.signOut', async () => {
    const fakeAuth = makeFakeAuth();
    const fakeFs = makeUserFirestore([]);
    const repo = createFirebaseAuth({ auth: fakeAuth.auth, firestore: fakeFs.firestore });

    await repo.signInWithEmailPassword('van@example.com', 'mk');
    expect(repo.auth.get().isSignedIn).toBe(true);

    await repo.signOut();
    expect(repo.auth.get()).toMatchObject({ isSignedIn: false, uid: null, role: 'MEMBER', errorMessage: null });
    expect(fakeAuth.signOutSpy).toHaveBeenCalledTimes(1);
  });
});
