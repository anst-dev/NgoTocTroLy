/**
 * Store hàng chờ đóng góp (singleton) — load 1 lần từ localStorage qua loadContributions,
 * mỗi action → cập nhật store + saveContributions. Mới nhất lên đầu (createdAtMillis giảm dần).
 */
import {
  normalizeDraft,
  loadContributions,
  saveContributions,
  type Contribution,
  type ContributionKind,
  type MemberDraft,
} from '../domain/contribution';
import { mergeContributionLists } from './contributionCloud';
import { createStore, type Store } from '../lib/store';
import { uid } from '../lib/utils';

const safeLocalStorage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

const newestFirst = (list: Contribution[]): Contribution[] => [...list].sort((a, b) => b.createdAtMillis - a.createdAtMillis);

/** Ghi nhớ storage của từng store để các action persist đúng chỗ (store không kèm storage). */
const storageOf = new WeakMap<Store<Contribution[]>, Storage | null>();

let singleton: Store<Contribution[]> | null = null;

/**
 * Store đóng góp của ứng dụng. Gọi không đối số → singleton đọc localStorage;
 * truyền `storage` (kể cả null) → store riêng cho test/không lưu.
 */
export function getContributionStore(storage?: Storage | null): Store<Contribution[]> {
  if (storage !== undefined) {
    const store = createStore<Contribution[]>(newestFirst(loadContributions(storage)));
    storageOf.set(store, storage);
    return store;
  }
  if (singleton === null) {
    const s = safeLocalStorage();
    singleton = createStore<Contribution[]>(newestFirst(loadContributions(s)));
    storageOf.set(singleton, s);
  }
  return singleton;
}

function commit(store: Store<Contribution[]>, next: Contribution[]): void {
  const sorted = newestFirst(next);
  store.set(sorted);
  saveContributions(storageOf.get(store) ?? null, sorted);
}

/** Người thân gửi bản nháp → thêm mới vào hàng chờ ở trạng thái PENDING. */
export function submitContribution(
  store: Store<Contribution[]>,
  args: { draft: MemberDraft; kind: ContributionKind; submitterName: string; submitterContact: string; note: string },
): Contribution {
  const contribution: Contribution = {
    id: `ctb_${uid().slice(0, 8)}`,
    kind: args.kind,
    status: 'PENDING',
    draft: normalizeDraft(args.draft),
    submitterName: args.submitterName.trim(),
    submitterContact: args.submitterContact.trim(),
    note: args.note.trim(),
    createdAtMillis: Date.now(),
    reviewedAtMillis: null,
    reviewNote: '',
  };
  commit(store, [contribution, ...store.get()]);
  return contribution;
}

/** Ban trị sự duyệt / từ chối — trả về bản ghi đã cập nhật (null nếu id không còn). */
export function setContributionStatus(
  store: Store<Contribution[]>,
  id: string,
  status: 'APPROVED' | 'REJECTED',
  reviewNote?: string,
): Contribution | null {
  const current = store.get();
  const target = current.find((c) => c.id === id);
  if (target === undefined) return null;
  const updated: Contribution = { ...target, status, reviewedAtMillis: Date.now(), reviewNote: reviewNote ?? '' };
  commit(store, current.map((c) => (c.id === id ? updated : c)));
  return updated;
}

/** Số bản đang chờ duyệt (hiện badge trên Hồ sơ & tiêu đề hàng chờ). */
export function pendingCount(store: Store<Contribution[]>): number {
  return store.get().filter((c) => c.status === 'PENDING').length;
}

/** Danh sách bản đang chờ duyệt, mới nhất lên đầu. */
export function pendingList(store: Store<Contribution[]>): Contribution[] {
  return store.get().filter((c) => c.status === 'PENDING');
}

/** Gộp doc Cloud về hàng chờ (cloud thắng trừ khi cục bộ có id mà cloud không có) + persist. */
export function mergeFromCloud(store: Store<Contribution[]>, remote: Contribution[]): void {
  commit(store, mergeContributionLists(store.get(), remote));
}
