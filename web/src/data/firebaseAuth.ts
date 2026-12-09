/**
 * Đăng nhập Firebase — port của data/auth/ClanAuthRepository.kt (NoOp + Firebase):
 * - Google (popup) + Email/Mật khẩu (đăng nhập & đăng ký), users/{uid} đồng bộ role.
 * - Không inject deps → nạp động từ firebaseApp.ts; thất bại → hành xử như NoOp.
 */
import type { ClanAuthRepository, ClanAuthState, ClanUserRole, FirestoreLike } from '../app/contracts';
import type { FirebaseApp } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import { createStore } from '../lib/store';
import { fail, ok, type Result } from '../lib/utils';
import { createFirestoreAdapter, getFirebaseApp, isFirebaseConfigured } from './firebaseApp';

/** Người dùng web rút gọn — chỉ dùng uid/email/displayName như FirebaseUser của Android. */
export interface WebUserLike {
  uid: string;
  email: string | null;
  displayName: string | null;
}

/** Giao diện FirebaseAuth tối giản để unit-test bằng fake. */
export interface WebAuthLike {
  currentUser: WebUserLike | null;
  onAuthStateChanged(cb: (user: WebUserLike | null) => void): () => void;
  signInWithEmailAndPassword(email: string, password: string): Promise<WebUserLike>;
  createUserWithEmailAndPassword(email: string, password: string): Promise<WebUserLike>;
  signOut(): Promise<void>;
}

export interface AuthDeps {
  auth: WebAuthLike;
  firestore: FirestoreLike;
  /** Web dùng signInWithPopup + GoogleAuthProvider — tách thành callback để fake khi test. */
  googleSignIn?: () => Promise<WebUserLike>;
}

const NO_CONFIG_MESSAGE = 'Chưa cấu hình google-services.json cho Firebase.';
const GOOGLE_NOT_ACTIVE_MESSAGE = 'Firebase chưa được kích hoạt (thiếu google-services.json).';

const nonBlank = (v: string | null | undefined): string | null =>
  v !== null && v !== undefined && v.trim() !== '' ? v : null;

/** err.localizedMessage ?: fallback của Kotlin. */
const messageOf = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message.trim() !== '' ? err.message : fallback;

/** ClanUserRole.fromFirestore — không khớp enum nào → MEMBER. */
const roleFromFirestore = (value: unknown): ClanUserRole => (value === 'ADMIN_ELDER' ? 'ADMIN_ELDER' : 'MEMBER');

// ───────────────────────── NoOpClanAuthRepository ─────────────────────────

export function createNoOpAuth(): ClanAuthRepository {
  const store = createStore<ClanAuthState>({
    isFirebaseConfigured: false,
    isSignedIn: false,
    uid: null,
    email: null,
    displayName: null,
    role: 'ADMIN_ELDER',
    isBusy: false,
    errorMessage: null,
  });
  return {
    auth: store,
    signInWithGoogle: () => Promise.resolve(fail(NO_CONFIG_MESSAGE)),
    signInWithEmailPassword: () => Promise.resolve(fail(NO_CONFIG_MESSAGE)),
    registerWithEmailPassword: () => Promise.resolve(fail(NO_CONFIG_MESSAGE)),
    signOut: () => Promise.resolve(),
    clearError: () => store.set({ errorMessage: null }),
  };
}

// ───────────────────────── FirebaseClanAuthRepository ─────────────────────────

const toWebUser = (user: User): WebUserLike => ({ uid: user.uid, email: user.email, displayName: user.displayName });

/** Bọc FirebaseAuth web thành WebAuthLike. */
const webAuthFrom = async (app: FirebaseApp): Promise<WebAuthLike> => {
  const mod = await import('firebase/auth');
  const fa: Auth = mod.getAuth(app);
  return {
    get currentUser() {
      return fa.currentUser ? toWebUser(fa.currentUser) : null;
    },
    onAuthStateChanged: (cb) => mod.onAuthStateChanged(fa, (user) => cb(user ? toWebUser(user) : null)),
    signInWithEmailAndPassword: async (email, password) => toWebUser((await mod.signInWithEmailAndPassword(fa, email, password)).user),
    createUserWithEmailAndPassword: async (email, password) =>
      toWebUser((await mod.createUserWithEmailAndPassword(fa, email, password)).user),
    signOut: () => mod.signOut(fa),
  };
};

export function createFirebaseAuth(deps?: AuthDeps): ClanAuthRepository {
  const store = createStore<ClanAuthState>({
    isFirebaseConfigured,
    isSignedIn: false,
    uid: null,
    email: null,
    displayName: null,
    role: 'MEMBER',
    isBusy: false,
    errorMessage: null,
  });

  let core: AuthDeps | null = deps ?? null;
  let resolving: Promise<AuthDeps | null> | null = null;

  /** Không inject → nạp động app + auth + firestore; lỗi/thiếu cấu hình → null (NoOp). */
  const ensureCore = async (): Promise<AuthDeps | null> => {
    if (core) return core;
    if (!resolving) {
      resolving = (async () => {
        try {
          const app = await getFirebaseApp();
          if (!app) return null;
          const [auth, adapter] = await Promise.all([webAuthFrom(app), createFirestoreAdapter(app)]);
          if (!adapter) return null;
          const mod = await import('firebase/auth');
          const googleSignIn = async (): Promise<WebUserLike> => {
            const cred = await mod.signInWithPopup(mod.getAuth(app), new mod.GoogleAuthProvider());
            return toWebUser(cred.user);
          };
          return { auth, firestore: adapter, googleSignIn };
        } catch {
          return null;
        }
      })();
    }
    core = await resolving;
    return core;
  };

  /** Port init { addAuthStateChanged }: mất user → reset state; có user → đồng bộ users/{uid}. */
  const attachListener = (c: AuthDeps): void => {
    c.auth.onAuthStateChanged((user) => {
      if (!user) {
        store.set({
          isFirebaseConfigured,
          isSignedIn: false,
          uid: null,
          email: null,
          displayName: null,
          role: 'MEMBER',
          isBusy: false,
          errorMessage: null,
        });
      } else {
        void syncUserDocument(c, user).catch(() => undefined);
      }
    });
  };

  // Trạng thái khởi tạo + listener: có deps sẵn thì đồng bộ ngay, không thì nạp nền.
  if (deps) {
    const user = deps.auth.currentUser;
    if (user) {
      store.set({
        isFirebaseConfigured,
        isSignedIn: true,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      });
    }
    attachListener(deps);
  } else {
    void ensureCore().then((c) => {
      if (!c) return;
      const user = c.auth.currentUser;
      if (user) {
        store.set({
          isFirebaseConfigured,
          isSignedIn: true,
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        });
      }
      attachListener(c);
    });
  }

  /** Port syncUserDocument: users/{uid} chưa có → tạo role MEMBER; có sẵn → đọc role + merge display_name/updated_at. */
  const syncUserDocument = async (
    c: AuthDeps,
    user: WebUserLike,
    fallbackDisplayName?: string,
  ): Promise<ClanAuthState> => {
    let resolvedRole: ClanUserRole = 'MEMBER';
    const resolvedName =
      nonBlank(user.displayName) ??
      nonBlank(fallbackDisplayName) ??
      (user.email !== null ? user.email.split('@')[0] : null) ??
      'Thành viên Họ Ngô';

    try {
      // Kotlin: db.collection("users").document(user.uid) + snap.exists() — đọc theo docId
      const snap = await c.firestore.getDoc('users', user.uid);
      if (snap === null) {
        await c.firestore.setDoc('users', user.uid, {
          uid: user.uid,
          email: user.email ?? '',
          display_name: resolvedName,
          role: 'MEMBER',
          linked_member_id: '',
          updated_at: Date.now(),
        });
      } else {
        const existing = snap.data();
        resolvedRole = roleFromFirestore(existing?.['role']);
        const existingName = nonBlank(typeof existing?.['display_name'] === 'string' ? (existing['display_name'] as string) : null);
        await c.firestore.setDoc(
          'users',
          user.uid,
          { display_name: existingName ?? resolvedName, updated_at: Date.now() },
          { merge: true },
        );
      }
    } catch {
      /* runCatching — Firestore lỗi vẫn giữ phiên đăng nhập cục bộ */
    }

    const updated: ClanAuthState = {
      isFirebaseConfigured,
      isSignedIn: true,
      uid: user.uid,
      email: user.email,
      displayName: resolvedName,
      role: resolvedRole,
      isBusy: false,
      errorMessage: null,
    };
    store.set(updated);
    return updated;
  };

  return {
    auth: store,

    async signInWithGoogle(): Promise<Result<ClanAuthState>> {
      const c = await ensureCore();
      if (!c) return fail(NO_CONFIG_MESSAGE);
      if (!c.googleSignIn) {
        store.set({ errorMessage: GOOGLE_NOT_ACTIVE_MESSAGE });
        return fail(GOOGLE_NOT_ACTIVE_MESSAGE);
      }
      try {
        store.set({ isBusy: true, errorMessage: null });
        const user = await c.googleSignIn();
        return ok(await syncUserDocument(c, user));
      } catch (err) {
        const message = messageOf(err, 'Không thể đăng nhập Google lúc này.');
        store.set({ isBusy: false, errorMessage: message });
        return fail(message);
      }
    },

    async signInWithEmailPassword(email: string, password: string): Promise<Result<ClanAuthState>> {
      const c = await ensureCore();
      if (!c) return fail(NO_CONFIG_MESSAGE);
      try {
        store.set({ isBusy: true, errorMessage: null });
        const user = await c.auth.signInWithEmailAndPassword(email.trim(), password);
        return ok(await syncUserDocument(c, user));
      } catch (err) {
        const message = messageOf(err, 'Sai email hoặc mật khẩu.');
        store.set({ isBusy: false, errorMessage: message });
        return fail(message);
      }
    },

    async registerWithEmailPassword(email: string, password: string, displayName: string): Promise<Result<ClanAuthState>> {
      const c = await ensureCore();
      if (!c) return fail(NO_CONFIG_MESSAGE);
      try {
        store.set({ isBusy: true, errorMessage: null });
        const user = await c.auth.createUserWithEmailAndPassword(email.trim(), password);
        return ok(await syncUserDocument(c, user, displayName.trim()));
      } catch (err) {
        const message = messageOf(err, 'Không thể tạo tài khoản mới.');
        store.set({ isBusy: false, errorMessage: message });
        return fail(message);
      }
    },

    async signOut(): Promise<void> {
      try {
        const c = core;
        if (c) await c.auth.signOut();
      } catch {
        /* runCatching */
      }
      store.set({
        isFirebaseConfigured,
        isSignedIn: false,
        uid: null,
        email: null,
        displayName: null,
        role: 'MEMBER',
        isBusy: false,
        errorMessage: null,
      });
    },

    clearError: () => store.set({ errorMessage: null }),
  };
}
