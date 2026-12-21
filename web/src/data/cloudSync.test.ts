/**
 * Test CloudSync: port round-trip mapper từ FirestoreAndAiContractTest.kt + hành vi listener/push/seed bằng fake FirestoreLike.
 */
import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../lib/store';
import type { ClanDb } from '../domain/types';
import type {
  ClanRepository,
  DocData,
  DocSnapshotLike,
  FirestoreLike,
  QueryLike,
} from '../app/contracts';
import type { Member, NgoTocKnowledge, Relationship, SupportRequest, TetSchedule } from '../domain/types';
import { emptyDraft, type Contribution } from '../domain/contribution';
import { initialMembers, initialRelationships } from '../domain/seed';
import { CLOUD_COLLECTIONS, createCloudSync, FirestoreClanMappers } from './cloudSync';
import { contributionToMap } from './contributionCloud';
import { getContributionStore } from './contributionStore';

// ───────────────────────── Fake ClanRepository / FirestoreLike ─────────────────────────

const emptyDb = (): ClanDb => ({ members: [], relationships: [], tetSchedules: [], supportRequests: [], knowledge: [] });

const makeRepo = (initial?: Partial<ClanDb>): ClanRepository & { persistSpy: () => void } => {
  const persistSpy = vi.fn();
  return {
    db: createStore<ClanDb>({ ...emptyDb(), ...initial }),
    persist: persistSpy,
    persistSpy,
    getUpcomingMemorials: () => notUsed(),
    findMemberAndRelation: () => notUsed(),
    getTetSchedules: () => notUsed(),
    createTetSchedule: () => notUsed(),
    updateTetRsvp: () => notUsed(),
    searchMentors: () => notUsed(),
    getSupportRequests: () => notUsed(),
    createSupportRequest: () => notUsed(),
    toggleSupportRequestResolved: () => notUsed(),
    upsertMember: () => notUsed(),
    upsertRelationship: () => notUsed(),
    searchNgoTocHistory: () => notUsed(),
  };
};

const notUsed = (): never => {
  throw new Error('Không dùng trong test CloudSync');
};

interface RegisteredListener {
  q: { name: string; wheres: Array<{ field: string; op: string; value: unknown }>; limitCount: number | null };
  cb: (docs: DocSnapshotLike[] | null, error: unknown) => void;
  unsubscribed: boolean;
}

function makeFakeFirestore(docSets: Record<string, DocSnapshotLike[]> = {}) {
  const registered: RegisteredListener[] = [];
  const setDocs: Array<{ collection: string; id: string; data: DocData; merge: boolean }> = [];
  const batchSets: Array<{ collection: string; id: string; data: DocData; merge: boolean }> = [];
  let commitCount = 0;

  const makeQuery = (q: RegisteredListener['q']): QueryLike => ({
    where: (field, op, value) => makeQuery({ ...q, wheres: [...q.wheres, { field, op, value }] }),
    limit: (count) => makeQuery({ ...q, limitCount: count }),
    get: async () => docSets[q.name] ?? [],
    onSnapshot: (cb) => {
      const entry: RegisteredListener = { q, cb, unsubscribed: false };
      registered.push(entry);
      return () => {
        entry.unsubscribed = true;
      };
    },
  });

  const firestore: FirestoreLike = {
    collection: (name) => makeQuery({ name, wheres: [], limitCount: null }),
    getDoc: async () => null,
    setDoc: async (collection, id, data, opts) => {
      setDocs.push({ collection, id, data: { ...data }, merge: opts?.merge === true });
    },
    updateDoc: async () => undefined,
    writeBatch: () => ({
      set: (collection, id, data, opts) => {
        batchSets.push({ collection, id, data: { ...data }, merge: opts?.merge === true });
      },
      commit: async () => {
        commitCount++;
      },
    }),
  };

  return { firestore, registered, setDocs, batchSets, getCommitCount: () => commitCount };
}

/** Chờ các microtask nội bộ (start/onLocalWrite chạy nền) hoàn tất. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

const until = async (cond: () => boolean): Promise<void> => {
  await vi.waitFor(() => {
    if (!cond()) throw new Error('điều kiện chưa đạt');
  });
};

const makeMember = (over: Partial<Member>): Member => ({
  id: 'm_x',
  fullName: 'Ngô X',
  aliases: [],
  generation: 1,
  isDeceased: false,
  avatarUrl: '',
  phone: '',
  zaloLink: '',
  location: '',
  occupation: '',
  mentorTags: [],
  isMentorAvailable: false,
  memorialInfo: null,
  ...over,
});

const makeContribution = (over: Partial<Contribution>): Contribution => ({
  id: 'ctb_1',
  kind: 'NEW_MEMBER',
  status: 'PENDING',
  draft: { ...emptyDraft(), fullName: 'Ngô Đóng Góp', generation: 4 },
  submitterName: 'Cháu Bảo',
  submitterContact: '0912345678',
  note: '',
  createdAtMillis: 1_700_000_000_000,
  reviewedAtMillis: null,
  reviewNote: '',
  ...over,
});

// ───────────────────────── Test ─────────────────────────

describe('FirestoreClanMappers', () => {
  // Port NGUYÊN `firestoreMappers_roundTripAllTwoTierModels` (FirestoreAndAiContractTest.kt dòng 25–89).
  it('firestoreMappers_roundTripAllTwoTierModels', () => {
    const member: Member = {
      id: 'm_test_1',
      fullName: 'Ngô Văn Test',
      aliases: ['Ông Test', 'Bác Test'],
      generation: 3,
      isDeceased: true,
      avatarUrl: '',
      phone: '0901234567',
      zaloLink: 'https://zalo.me/0901234567',
      facebookLink: 'https://facebook.com/ngoducminh',
      location: 'Hà Nội',
      occupation: 'Kỹ sư',
      mentorTags: ['Xây dựng'],
      isMentorAvailable: false,
      memorialInfo: {
        lunarDay: 12,
        lunarMonth: 8,
        isLeapMonth: false,
        graveLat: 21.0285,
        graveLng: 105.8542,
        biography: 'Tiểu sử mẫu',
      },
    };
    expect(FirestoreClanMappers.docToMember(member.id, FirestoreClanMappers.memberToMap(member))).toEqual(member);

    const rel: Relationship = { id: 'r_1', fromMemberId: 'm_2', toMemberId: 'm_1', relationType: 'FATHER' };
    expect(FirestoreClanMappers.docToRelationship(rel.id, FirestoreClanMappers.relationshipToMap(rel))).toEqual(rel);

    const tet: TetSchedule = {
      id: 'tet_1',
      title: 'Chúc Tết sáng Mùng 1',
      startTimeIso: '08:00',
      stops: ['Từ đường', 'Nhà Bác Cả'],
      leaderName: 'Anh Minh',
      participants: [{ memberId: 'm_1', memberName: 'Anh Minh', status: 'JOINED' }],
    };
    expect(FirestoreClanMappers.docToTetSchedule(tet.id, FirestoreClanMappers.tetScheduleToMap(tet))).toEqual(tet);

    const sup: SupportRequest = {
      id: 'sup_1',
      title: 'Hỗ trợ học bổng',
      description: 'Chi tiết',
      visibility: 'CORE_ELDERS_ONLY',
      status: 'OPEN',
      createdBy: 'm_1',
      createdByName: 'Anh Minh',
      createdAtMillis: 1_700_000_000_000,
    };
    expect(FirestoreClanMappers.docToSupportRequest(sup.id, FirestoreClanMappers.supportRequestToMap(sup, 'uid_1'))).toEqual(sup);

    const knowledge: NgoTocKnowledge = {
      id: 'k_1',
      category: 'LICH_SU',
      title: 'Ngô Quyền',
      contentChunk: 'Chiến thắng Bạch Đằng 938',
      sourceUrl: 'https://ngotoc.vn/lich-su',
      keywords: ['ngô quyền', 'bạch đằng'],
    };
    expect(FirestoreClanMappers.docToKnowledge(knowledge.id, FirestoreClanMappers.knowledgeToMap(knowledge))).toEqual(knowledge);
  });

  it('doc thiếu trường bắt buộc / sai enum → trả null hoặc giá trị mặc định như Kotlin', () => {
    expect(FirestoreClanMappers.docToMember('d1', { generation: 2 })).toBeNull(); // thiếu full_name
    expect(FirestoreClanMappers.docToMember('d1', undefined)).toBeNull();
    expect(FirestoreClanMappers.docToRelationship('d2', { from_member_id: 'a' })).toBeNull(); // thiếu to/relation
    expect(FirestoreClanMappers.docToTetSchedule('d3', { title: 'Tuyến', participants: [{ member_id: 'm', status: 'SAI' }] }))
      .toEqual({ id: 'd3', title: 'Tuyến', startTimeIso: '', stops: [], leaderName: '', participants: [] });
    expect(FirestoreClanMappers.docToSupportRequest('d4', { title: 'Xin hỗ trợ' })).toMatchObject({
      id: 'd4',
      visibility: 'ALL_CLAN',
      status: 'OPEN',
    });
    expect(FirestoreClanMappers.docToKnowledge('d5', { title: 'Tri thức' })).toMatchObject({
      category: 'LICH_SU',
      sourceUrl: 'https://ngotoc.vn/',
    });
  });
});

describe('createCloudSync.start', () => {
  it('start(true) đăng đúng 6 listener; start(false) thì support lọc ALL_CLAN + contributions lọc author_uid', async () => {
    const adminFake = makeFakeFirestore({});
    const adminCloud = createCloudSync(makeRepo(), { firestore: adminFake.firestore, getUid: () => 'uid_1' });
    adminCloud.start(true);
    await until(() => adminFake.registered.length === 6);
    expect(adminFake.registered.map((r) => r.q.name)).toEqual([
      'members',
      'relationships',
      'tet_schedules',
      'support_requests',
      'ngotoc_knowledge',
      'contributions',
    ]);
    expect(adminFake.registered.find((r) => r.q.name === 'support_requests')?.q.wheres).toEqual([]);
    expect(adminFake.registered.find((r) => r.q.name === 'contributions')?.q.wheres).toEqual([]);

    const memberFake = makeFakeFirestore({});
    const memberCloud = createCloudSync(makeRepo(), { firestore: memberFake.firestore, getUid: () => 'uid_1' });
    memberCloud.start(false);
    await until(() => memberFake.registered.length === 6);
    expect(memberFake.registered.find((r) => r.q.name === 'support_requests')?.q.wheres).toEqual([
      { field: 'visibility', op: '==', value: 'ALL_CLAN' },
    ]);
    expect(memberFake.registered.find((r) => r.q.name === 'contributions')?.q.wheres).toEqual([
      { field: 'author_uid', op: '==', value: 'uid_1' },
    ]);
  });

  it('snapshot trả doc member → gộp vào repo.db giữ sort (generation, fullName); doc lỗi bỏ qua', async () => {
    const repo = makeRepo({
      members: [makeMember({ id: 'm_hi', fullName: 'Ngô Hi', generation: 3 }), makeMember({ id: 'm_be', fullName: 'Ngô Bê', generation: 1 })],
    });
    const fake = makeFakeFirestore({});
    const cloud = createCloudSync(repo, { firestore: fake.firestore, getUid: () => 'uid_1' });
    cloud.start(true);
    await until(() => fake.registered.length === 6);

    const membersCb = fake.registered.find((r) => r.q.name === 'members')!.cb;
    membersCb([{ id: 'm_anh', data: () => ({ full_name: 'Ngô Ánh', generation: 2, aliases: ['Út Ánh'] }) }], null);
    const members = repo.db.get().members;
    expect(members.map((m) => m.id)).toEqual(['m_be', 'm_anh', 'm_hi']);
    expect(members[1]).toEqual({
      id: 'm_anh',
      fullName: 'Ngô Ánh',
      aliases: ['Út Ánh'],
      generation: 2,
      isDeceased: false,
      avatarUrl: '',
      phone: '',
      zaloLink: '',
      facebookLink: '',
      location: '',
      occupation: '',
      mentorTags: [],
      isMentorAvailable: false,
      memorialInfo: null,
    });

    // Doc lỗi (thiếu full_name) → bỏ qua, db giữ nguyên
    membersCb([{ id: 'm_loi', data: () => ({ generation: 9 }) }], null);
    expect(repo.db.get().members.map((m) => m.id)).toEqual(['m_be', 'm_anh', 'm_hi']);
    // Mỗi lô merge hợp lệ → persist localStorage đúng 1 lần
    expect(repo.persistSpy).toHaveBeenCalledTimes(1);
  });

  it('local chỉ có dữ liệu mẫu (sample seed) + remote có bản ghi thật (m_ngo_sy_*) → thay thế sạch không trộn lẫn', async () => {
    const repo = makeRepo({
      members: initialMembers(),
      relationships: initialRelationships(),
    });
    const fake = makeFakeFirestore({});
    const cloud = createCloudSync(repo, { firestore: fake.firestore, getUid: () => 'uid_1' });
    cloud.start(true);
    await until(() => fake.registered.length === 6);

    const membersCb = fake.registered.find((r) => r.q.name === 'members')!.cb;
    const relsCb = fake.registered.find((r) => r.q.name === 'relationships')!.cb;
    membersCb(
      [
        { id: 'm_ngo_sy_tuan_anh', data: () => ({ full_name: 'Ngô Sỹ Tuấn Anh', generation: 4 }) },
        { id: 'm_ngo_sy_danh', data: () => ({ full_name: 'Ngô Sỹ Danh', generation: 1 }) },
      ],
      null,
    );
    relsCb(
      [
        {
          id: 'r_kha_danh',
          data: () => ({ from_member_id: 'm_ngo_sy_kha', to_member_id: 'm_ngo_sy_danh', relation_type: 'FATHER' }),
        },
      ],
      null,
    );

    expect(repo.db.get().members.map((m) => m.id)).toEqual(['m_ngo_sy_danh', 'm_ngo_sy_tuan_anh']);
    expect(repo.db.get().relationships.map((r) => r.id)).toEqual(['r_kha_danh']);
  });

  it('stop() gỡ hết listener; start cùng uid lần 2 không đăng đúp', async () => {
    const fake = makeFakeFirestore({});
    const cloud = createCloudSync(makeRepo(), { firestore: fake.firestore, getUid: () => 'uid_1' });
    cloud.start(true);
    await until(() => fake.registered.length === 6);

    cloud.start(true); // cùng uid + đã có listener → không đăng thêm (lastSyncedUid của Kotlin)
    await flush();
    expect(fake.registered.length).toBe(6);

    cloud.stop();
    expect(fake.registered.every((r) => r.unsubscribed)).toBe(true);
    cloud.stop(); // gọi lần nữa vẫn an toàn
  });

  it('snapshot contributions → gộp vào hàng chờ: cloud thắng trùng id, bản cục bộ cloud chưa có thì giữ', async () => {
    const contribStore = getContributionStore(null);
    contribStore.set([
      makeContribution({ id: 'ctb_offline', createdAtMillis: 1_700_000_500_000 }),
      makeContribution({ id: 'ctb_1' }),
    ]);
    const fake = makeFakeFirestore({});
    const cloud = createCloudSync(makeRepo(), {
      firestore: fake.firestore,
      getUid: () => 'uid_1',
      contributionsStore: contribStore,
    });
    cloud.start(true);
    await until(() => fake.registered.length === 6);
    const cb = fake.registered.find((r) => r.q.name === 'contributions')!.cb;
    cb(
      [
        {
          id: 'ctb_1',
          data: () =>
            contributionToMap(makeContribution({ id: 'ctb_1', status: 'APPROVED', reviewedAtMillis: 1, reviewNote: 'ok' }), 'uid_1'),
        },
        { id: 'ctb_2', data: () => contributionToMap(makeContribution({ id: 'ctb_2', createdAtMillis: 1_700_000_900_000 }), 'uid_2') },
        { id: 'ctb_loi', data: () => ({ kind: 'NEW_MEMBER', draft: { generation: 3 } }) }, // thiếu full_name → bỏ qua
      ],
      null,
    );
    const list = contribStore.get();
    expect(list.map((c) => c.id)).toEqual(['ctb_2', 'ctb_offline', 'ctb_1']);
    expect(list.find((c) => c.id === 'ctb_1')?.status).toBe('APPROVED');
    expect(list.find((c) => c.id === 'ctb_offline')?.status).toBe('PENDING');
    contribStore.set([]);
  });
});

describe('createCloudSync.onLocalWrite', () => {
  it('pushDocSafely: setDoc(merge) với payload mapper; id lạ/chưa đăng nhập → im lặng', async () => {
    const repo = makeRepo({ members: [makeMember({ id: 'm_1', fullName: 'Ngô Minh', generation: 2 })] });
    const fake = makeFakeFirestore({});
    const cloud = createCloudSync(repo, { firestore: fake.firestore, getUid: () => 'uid_9' });

    cloud.onLocalWrite('members', 'm_1');
    await flush();
    expect(fake.setDocs).toEqual([
      {
        collection: CLOUD_COLLECTIONS.members,
        id: 'm_1',
        data: FirestoreClanMappers.memberToMap(makeMember({ id: 'm_1', fullName: 'Ngô Minh', generation: 2 })),
        merge: true,
      },
    ]);

    cloud.onLocalWrite('members', 'm_khong_ton_tai');
    await flush();
    expect(fake.setDocs.length).toBe(1);

    const anonymous = createCloudSync(repo, { firestore: fake.firestore, getUid: () => null });
    anonymous.onLocalWrite('members', 'm_1');
    await flush();
    expect(fake.setDocs.length).toBe(1);
  });

  it('onLocalWrite("contributions", id) → setDoc merge payload kèm author_uid; id lạ → im lặng', async () => {
    const contribStore = getContributionStore(null);
    const c = makeContribution({ id: 'ctb_push' });
    contribStore.set([c]);
    const fake = makeFakeFirestore({});
    const cloud = createCloudSync(makeRepo(), {
      firestore: fake.firestore,
      getUid: () => 'uid_7',
      contributionsStore: contribStore,
    });

    cloud.onLocalWrite('contributions', 'ctb_push');
    await flush();
    expect(fake.setDocs).toEqual([
      { collection: CLOUD_COLLECTIONS.contributions, id: 'ctb_push', data: contributionToMap(c, 'uid_7'), merge: true },
    ]);

    cloud.onLocalWrite('contributions', 'ctb_khong_ton_tai');
    await flush();
    expect(fake.setDocs.length).toBe(1);
    contribStore.set([]);
  });
});

describe('createCloudSync.seedCloudIfEmpty', () => {
  it('members rỗng + admin → batch 31 bản ghi (10 member + 12 rel + 2 tet + 2 support + 5 knowledge), trả ok 31', async () => {
    const fake = makeFakeFirestore({});
    const cloud = createCloudSync(makeRepo(), { firestore: fake.firestore, getUid: () => 'uid_1' });
    const result = await cloud.seedCloudIfEmpty(true);
    expect(result).toEqual({ ok: true, value: 31 });
    expect(fake.batchSets.length).toBe(31);
    expect(fake.getCommitCount()).toBe(1);
    expect(fake.batchSets[0]).toEqual({
      collection: CLOUD_COLLECTIONS.members,
      id: 'm_cu_to',
      data: FirestoreClanMappers.memberToMap(initialMembers()[0]),
      merge: true,
    });
    expect(fake.batchSets.filter((b) => b.collection === CLOUD_COLLECTIONS.knowledge).length).toBe(5);
  });

  it('không phải admin: chỉ support ALL_CLAN, không knowledge → 25', async () => {
    const fake = makeFakeFirestore({});
    const cloud = createCloudSync(makeRepo(), { firestore: fake.firestore, getUid: () => 'uid_1' });
    expect(await cloud.seedCloudIfEmpty(false)).toEqual({ ok: true, value: 25 });
    expect(fake.batchSets.filter((b) => b.collection === CLOUD_COLLECTIONS.supportRequests).length).toBe(1);
    expect(fake.batchSets.filter((b) => b.collection === CLOUD_COLLECTIONS.knowledge).length).toBe(0);
  });

  it('members có sẵn → không đẩy gì, trả 0', async () => {
    const fake = makeFakeFirestore({ members: [{ id: 'm_seed', data: () => ({ full_name: 'Ngô Seed' }) }] });
    const cloud = createCloudSync(makeRepo(), { firestore: fake.firestore, getUid: () => 'uid_1' });
    expect(await cloud.seedCloudIfEmpty(true)).toEqual({ ok: true, value: 0 });
    expect(fake.batchSets.length).toBe(0);
    expect(fake.getCommitCount()).toBe(0);
  });

  it('thiếu firestore / chưa đăng nhập → fail đúng thông điệp Kotlin', async () => {
    const noFirestore = createCloudSync(makeRepo(), { firestore: null, getUid: () => 'uid_1' });
    expect(await noFirestore.seedCloudIfEmpty(true)).toEqual({ ok: false, error: 'Firestore chưa sẵn sàng.' });

    const fake = makeFakeFirestore({});
    const noUid = createCloudSync(makeRepo(), { firestore: fake.firestore, getUid: () => null });
    expect(await noUid.seedCloudIfEmpty(true)).toEqual({ ok: false, error: 'Cần đăng nhập trước khi đồng bộ lên Cloud.' });
    expect(fake.batchSets.length).toBe(0);
  });
});
