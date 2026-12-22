/**
 * Đồng bộ đám mây 2 chiều — port của FirestoreSyncedClanRepository.kt + FirestoreClanMappers.kt:
 * - Snapshot listeners 5 collection (members, relationships, tet_schedules, support_requests, ngotoc_knowledge)
 *   + hàng chờ `contributions` (W9: admin nghe tất cả, member nghe theo author_uid).
 * - onLocalWrite = pushDocSafely (set merge, im lặng khi lỗi/chưa đăng nhập).
 * - seedCloudIfEmpty: đẩy dữ liệu khởi tạo nếu backend còn trống.
 *
 * Kiến trúc 3 tầng NGHIÊM NGỘT Web → ABP Backend → DB: backend duy nhất là ABP REST API
 * (createAbpApiAdapter) — KHÔNG có fallback Firestore/Supabase trực tiếp từ client.
 */
import type { ClanRepository, CloudSync, DocData, FirestoreLike, QueryLike } from '../app/contracts';
import type {
  ClanDb,
  Collection,
  KnowledgeCategory,
  Member,
  MemorialInfo,
  NgoTocKnowledge,
  Relationship,
  RelationType,
  RsvpStatus,
  SupportRequest,
  SupportStatus,
  SupportVisibility,
  TetParticipant,
  TetSchedule,
} from '../domain/types';
import type { Contribution } from '../domain/contribution';
import type { Store } from '../lib/store';
import { KNOWLEDGE_CATEGORIES, RELATION_TYPES, SUPPORT_VISIBILITIES } from '../domain/types';
import {
  initialMembers,
  initialNgoTocKnowledge,
  initialRelationships,
  initialSupportRequests,
  initialTetSchedules,
  SAMPLE_SEED_IDS,
} from '../domain/seed';
import { fail, ok, type Result } from '../lib/utils';
<<<<<<< HEAD
import { createAbpApiAdapter } from './abpApiAdapter';
import { backendConfig, isAbpApiConfigured } from './backendConfig';
=======
import { createCloudAdapter, isCloudConfigured } from './cloudAdapter';
import { getFirebaseApp } from './firebaseApp';
>>>>>>> origin/feat/abp-supabase-backend
import { contributionToMap, docToContribution, CONTRIBUTIONS_COLLECTION } from './contributionCloud';
import { getContributionStore, mergeFromCloud } from './contributionStore';

/** Tên collection trên Firestore — GIỐNG HỆT companion object của Kotlin. */
export const CLOUD_COLLECTIONS = {
  members: 'members',
  relationships: 'relationships',
  tetSchedules: 'tet_schedules',
  supportRequests: 'support_requests',
  knowledge: 'ngotoc_knowledge',
  contributions: CONTRIBUTIONS_COLLECTION,
} as const;

// ───────────── Helpers mô phỏng `as? String` / `as? Number` / `runCatching { Enum.valueOf }` của Kotlin ─────────────

const asString = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const asNumber = (v: unknown): number | null => (typeof v === 'number' ? v : null);
const nonBlank = (v: string | null): string | null => (v !== null && v.trim() !== '' ? v : null);
const strOr = (v: unknown, dflt: string): string => asString(v) ?? dflt;
const boolOr = (v: unknown, dflt: boolean): boolean => (typeof v === 'boolean' ? v : dflt);
const intOr = (v: unknown, dflt: number): number => {
  const n = asNumber(v);
  return n === null ? dflt : Math.trunc(n);
};
const stringList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const asEnum = <T extends string>(allowed: readonly T[], v: unknown): T | null => {
  const s = asString(v);
  return s !== null && (allowed as readonly string[]).includes(s) ? (s as T) : null;
};
const asMap = (v: unknown): DocData | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as DocData) : null;
const idOrDocId = (v: unknown, docId: string): string => nonBlank(asString(v)) ?? docId;

const RSVP_STATUSES: readonly RsvpStatus[] = ['JOINED', 'DECLINED'];
const SUPPORT_STATUSES: readonly SupportStatus[] = ['OPEN', 'RESOLVED'];

/**
 * Bộ chuyển đổi thuần giữa Domain Models và Map Firestore — port NGUYÊN FirestoreClanMappers.kt.
 * Đọc `as? String` / `as? Number` + giá trị mặc định đúng từng trường; doc thiếu trường bắt buộc → null.
 */
export const FirestoreClanMappers = {
  memberToMap(member: Member): DocData {
    return {
      id: member.id,
      full_name: member.fullName,
      aliases: member.aliases,
      generation: member.generation,
      is_deceased: member.isDeceased,
      avatar_url: member.avatarUrl,
      phone: member.phone,
      zalo_link: member.zaloLink,
      facebook_link: member.facebookLink ?? '',
      location: member.location,
      occupation: member.occupation,
      mentor_tags: member.mentorTags,
      is_mentor_available: member.isMentorAvailable,
      memorial_info:
        member.memorialInfo === null
          ? null
          : {
              lunar_day: member.memorialInfo.lunarDay,
              lunar_month: member.memorialInfo.lunarMonth,
              is_leap_month: member.memorialInfo.isLeapMonth,
              grave_lat: member.memorialInfo.graveLat,
              grave_lng: member.memorialInfo.graveLng,
              biography: member.memorialInfo.biography,
            },
    };
  },

  docToMember(docId: string, data: DocData | undefined): Member | null {
    if (data === undefined) return null;
    const fullName = nonBlank(asString(data['full_name']));
    if (fullName === null) return null;
    const memorialMap = asMap(data['memorial_info']);
    let memorialInfo: MemorialInfo | null = null;
    if (memorialMap !== null) {
      const lunarDay = asNumber(memorialMap['lunar_day']);
      const lunarMonth = asNumber(memorialMap['lunar_month']);
      if (lunarDay !== null && lunarMonth !== null) {
        memorialInfo = {
          lunarDay: Math.trunc(lunarDay),
          lunarMonth: Math.trunc(lunarMonth),
          isLeapMonth: boolOr(memorialMap['is_leap_month'], false),
          graveLat: asNumber(memorialMap['grave_lat']),
          graveLng: asNumber(memorialMap['grave_lng']),
          biography: strOr(memorialMap['biography'], ''),
        };
      }
    }
    return {
      id: idOrDocId(data['id'], docId),
      fullName,
      aliases: stringList(data['aliases']),
      generation: intOr(data['generation'], 1),
      isDeceased: boolOr(data['is_deceased'], false),
      avatarUrl: strOr(data['avatar_url'], ''),
      phone: strOr(data['phone'], ''),
      zaloLink: strOr(data['zalo_link'], ''),
      // Doc cũ thiếu trường → '' (optional trên model)
      facebookLink: strOr(data['facebook_link'], ''),
      location: strOr(data['location'], ''),
      occupation: strOr(data['occupation'], ''),
      mentorTags: stringList(data['mentor_tags']),
      isMentorAvailable: boolOr(data['is_mentor_available'], false),
      memorialInfo,
    };
  },

  relationshipToMap(rel: Relationship): DocData {
    return {
      id: rel.id,
      from_member_id: rel.fromMemberId,
      to_member_id: rel.toMemberId,
      relation_type: rel.relationType,
    };
  },

  docToRelationship(docId: string, data: DocData | undefined): Relationship | null {
    if (data === undefined) return null;
    const fromMemberId = nonBlank(asString(data['from_member_id']));
    if (fromMemberId === null) return null;
    const toMemberId = nonBlank(asString(data['to_member_id']));
    if (toMemberId === null) return null;
    const relationType = asEnum<RelationType>(RELATION_TYPES, data['relation_type']);
    if (relationType === null) return null;
    return { id: idOrDocId(data['id'], docId), fromMemberId, toMemberId, relationType };
  },

  tetScheduleToMap(schedule: TetSchedule): DocData {
    return {
      id: schedule.id,
      title: schedule.title,
      start_time: schedule.startTimeIso,
      stops: schedule.stops,
      leader_name: schedule.leaderName,
      participants: schedule.participants.map((p) => ({
        member_id: p.memberId,
        member_name: p.memberName,
        status: p.status,
      })),
    };
  },

  docToTetSchedule(docId: string, data: DocData | undefined): TetSchedule | null {
    if (data === undefined) return null;
    const title = nonBlank(asString(data['title']));
    if (title === null) return null;
    const participantsRaw: unknown[] = Array.isArray(data['participants']) ? data['participants'] : [];
    const participants: TetParticipant[] = [];
    for (const raw of participantsRaw) {
      const m = asMap(raw);
      if (m === null) continue;
      const memberId = nonBlank(asString(m['member_id']));
      const status = asEnum<RsvpStatus>(RSVP_STATUSES, m['status']);
      if (memberId === null || status === null) continue;
      participants.push({ memberId, memberName: strOr(m['member_name'], ''), status });
    }
    return {
      id: idOrDocId(data['id'], docId),
      title,
      startTimeIso: strOr(data['start_time'], ''),
      stops: stringList(data['stops']),
      leaderName: strOr(data['leader_name'], ''),
      participants,
    };
  },

  supportRequestToMap(req: SupportRequest, authorUid: string): DocData {
    return {
      id: req.id,
      title: req.title,
      description: req.description,
      visibility: req.visibility,
      status: req.status,
      created_by: req.createdBy,
      created_by_name: req.createdByName,
      created_at: req.createdAtMillis,
      author_uid: authorUid,
    };
  },

  docToSupportRequest(docId: string, data: DocData | undefined): SupportRequest | null {
    if (data === undefined) return null;
    const title = nonBlank(asString(data['title']));
    if (title === null) return null;
    return {
      id: idOrDocId(data['id'], docId),
      title,
      description: strOr(data['description'], ''),
      visibility: asEnum<SupportVisibility>(SUPPORT_VISIBILITIES, data['visibility']) ?? 'ALL_CLAN',
      status: asEnum<SupportStatus>(SUPPORT_STATUSES, data['status']) ?? 'OPEN',
      createdBy: strOr(data['created_by'], ''),
      createdByName: strOr(data['created_by_name'], ''),
      createdAtMillis: asNumber(data['created_at']) ?? Date.now(),
    };
  },

  knowledgeToMap(item: NgoTocKnowledge): DocData {
    return {
      id: item.id,
      category: item.category,
      title: item.title,
      content_chunk: item.contentChunk,
      source_url: item.sourceUrl,
      keywords: item.keywords,
    };
  },

  docToKnowledge(docId: string, data: DocData | undefined): NgoTocKnowledge | null {
    if (data === undefined) return null;
    const title = nonBlank(asString(data['title']));
    if (title === null) return null;
    const category = asEnum<KnowledgeCategory>(KNOWLEDGE_CATEGORIES, data['category']) ?? 'LICH_SU';
    return {
      id: idOrDocId(data['id'], docId),
      category,
      title,
      contentChunk: strOr(data['content_chunk'], ''),
      sourceUrl: strOr(data['source_url'], 'https://ngotoc.vn/'),
      keywords: stringList(data['keywords']),
    };
  },
};

// Quy ước sort của DAO Room cục bộ — giữ nguyên sau khi gộp doc Cloud mới về.
const byGenerationName = (a: Member, b: Member): number =>
  a.generation - b.generation || (a.fullName < b.fullName ? -1 : a.fullName > b.fullName ? 1 : 0);
const byStartTimeIso = (a: TetSchedule, b: TetSchedule): number =>
  a.startTimeIso < b.startTimeIso ? -1 : a.startTimeIso > b.startTimeIso ? 1 : 0;
const byCreatedAtDesc = (a: SupportRequest, b: SupportRequest): number => b.createdAtMillis - a.createdAtMillis;

/**
 * Port của FirestoreSyncedClanRepository (phần Cloud) trên backend ABP.
 * opts cho phép inject fake FirestoreLike / getUid khi unit-test; không inject → dùng ABP API
 * same-origin qua dev-proxy (cần VITE_API_BASE_URL).
 */
export function createCloudSync(
  repo: ClanRepository,
  opts?: { firestore?: FirestoreLike | null; getUid?: () => string | null; contributionsStore?: Store<Contribution[]> },
): CloudSync {
  const injected = opts?.firestore !== undefined;
  let firestoreRef: FirestoreLike | null = opts?.firestore ?? null;
  let adapterPromise: Promise<FirestoreLike | null> | null = null;
  let listeners: Array<() => void> = [];
  let lastSyncedUid: string | null = null;

  // Hàng chờ đóng góp: inject cho test; không thì dùng singleton (localStorage) như màn Đóng góp.
  let contributionStoreRef: Store<Contribution[]> | null = null;
  const getContribStore = (): Store<Contribution[]> => {
    if (opts?.contributionsStore !== undefined) return opts.contributionsStore;
    if (contributionStoreRef === null) contributionStoreRef = getContributionStore();
    return contributionStoreRef;
  };

  // Không inject getUid → null (uid đến từ phiên đăng nhập ABP qua opts.getUid ở main.tsx).
  const getUid = (): string | null => (opts?.getUid ? opts.getUid() : null);

  /**
   * Backend đám mây duy nhất: ABP REST API (FirestoreLike qua createAbpApiAdapter).
   * Inject (test) → dùng đúng đối tượng được truyền; không cấu hình VITE_API_BASE_URL → null
   * (chạy chế độ cục bộ). KHÔNG có đường Firestore/Supabase trực tiếp từ client.
   */
  const resolveBackend = (): Promise<FirestoreLike | null> => {
    if (injected) return Promise.resolve(firestoreRef);
    if (!isAbpApiConfigured) return Promise.resolve(null);
    if (!adapterPromise) {
<<<<<<< HEAD
      adapterPromise = Promise.resolve(createAbpApiAdapter(backendConfig.apiBaseUrl));
=======
      adapterPromise = createCloudAdapter().catch(() => null);
>>>>>>> origin/feat/abp-supabase-backend
    }
    return adapterPromise;
  };

  /**
   * Gộp doc Cloud về db cục bộ theo id (REPLACE như dao.insert* của Kotlin — ghi thẳng db,
   * KHÔNG qua repo.upsert để không chạy ngược pushDocSafely gây vòng lặp echo), rồi sort lại đúng quy ước DAO Room.
   */
  const mergeInto = <K extends Collection>(
    key: K,
    remote: ClanDb[K],
    compare?: (a: ClanDb[K][number], b: ClanDb[K][number]) => number,
  ): void => {
    const local = repo.db.get()[key];
    // Cloud có ít nhất 1 bản ghi thật → dữ liệu mẫu (m_cu_to, r1, …) bị LOẠI BỎ sạch khỏi local,
    // kể cả khi local đã bị trộn sẵn mẫu + thật từ các phiên cũ (không chỉ khi local toàn mẫu).
    const hasNonSeedRemote = remote.some((item) => !SAMPLE_SEED_IDS[key].has(item.id));

    let merged: ClanDb[K];
    if (hasNonSeedRemote) {
      const byId = new Map<string, ClanDb[K][number]>();
      for (const item of local) {
        if (!SAMPLE_SEED_IDS[key].has(item.id)) byId.set(item.id, item);
      }
      for (const item of remote) byId.set(item.id, item);
      merged = [...byId.values()] as ClanDb[K];
    } else {
      const byId = new Map<string, ClanDb[K][number]>();
      for (const item of local) byId.set(item.id, item);
      for (const item of remote) byId.set(item.id, item);
      merged = [...byId.values()] as ClanDb[K];
    }
    if (compare) merged.sort(compare);
    const patch: Partial<ClanDb> = {};
    (patch as Record<Collection, unknown>)[key] = merged;
    if (key === 'members' && hasNonSeedRemote) {
      const currentDb = repo.db.get();
      patch.tetSchedules = currentDb.tetSchedules.filter((t) => !SAMPLE_SEED_IDS.tetSchedules.has(t.id));
      patch.supportRequests = currentDb.supportRequests.filter((s) => !SAMPLE_SEED_IDS.supportRequests.has(s.id));
    }
    repo.db.set(patch);
    // Persist dữ liệu đã merge xuống localStorage (một lần cuối mỗi lô)
    repo.persist?.();
  };

  /** addSnapshotListener: lỗi → bỏ qua; doc đọc được → merge về db (chỉ khi có ít nhất 1 doc hợp lệ). */
  const subscribe = <T>(
    query: QueryLike,
    toModel: (docId: string, data: DocData | undefined) => T | null,
    merge: (remote: T[]) => void,
  ): (() => void) =>
    query.onSnapshot((docs, error) => {
      if (error !== null || docs === null) return;
      const remote: T[] = [];
      for (const doc of docs) {
        const model = toModel(doc.id, doc.data());
        if (model !== null) remote.push(model);
      }
      if (remote.length > 0) merge(remote);
    });

  const start = (isAdminElder: boolean): void => {
    const uid = getUid();
    if (!uid) return;
    void (async () => {
      const db = await resolveBackend();
      if (!db) return;
      // Giống Kotlin: đã đăng ký cho đúng uid này rồi → không đăng đúp.
      if (lastSyncedUid === uid && listeners.length > 0) return;
      stop();
      lastSyncedUid = uid;
      const supportQuery = isAdminElder
        ? db.collection(CLOUD_COLLECTIONS.supportRequests)
        : db.collection(CLOUD_COLLECTIONS.supportRequests).where('visibility', '==', 'ALL_CLAN');
      // Hàng chờ đóng góp: admin/bô lão nghe TẤT CẢ để duyệt từ xa; member chỉ nghe doc của mình.
      const contributionsQuery = isAdminElder
        ? db.collection(CLOUD_COLLECTIONS.contributions)
        : db.collection(CLOUD_COLLECTIONS.contributions).where('author_uid', '==', uid);
      listeners = [
        subscribe(db.collection(CLOUD_COLLECTIONS.members), FirestoreClanMappers.docToMember, (remote) =>
          mergeInto('members', remote, byGenerationName),
        ),
        subscribe(db.collection(CLOUD_COLLECTIONS.relationships), FirestoreClanMappers.docToRelationship, (remote) =>
          mergeInto('relationships', remote),
        ),
        subscribe(db.collection(CLOUD_COLLECTIONS.tetSchedules), FirestoreClanMappers.docToTetSchedule, (remote) =>
          mergeInto('tetSchedules', remote, byStartTimeIso),
        ),
        subscribe(supportQuery, FirestoreClanMappers.docToSupportRequest, (remote) =>
          mergeInto('supportRequests', remote, byCreatedAtDesc),
        ),
        subscribe(db.collection(CLOUD_COLLECTIONS.knowledge), FirestoreClanMappers.docToKnowledge, (remote) =>
          mergeInto('knowledge', remote),
        ),
        subscribe(contributionsQuery, docToContribution, (remote) => mergeFromCloud(getContribStore(), remote)),
      ];
    })();
  };

  const stop = (): void => {
    for (const unsubscribe of listeners) {
      try {
        unsubscribe();
      } catch {
        /* runCatching { it.remove() } */
      }
    }
    listeners = [];
    lastSyncedUid = null;
  };

  const buildPayload = (collection: Collection | 'contributions', id: string, uid: string): DocData | null => {
    const db = repo.db.get();
    switch (collection) {
      case 'members': {
        const member = db.members.find((x) => x.id === id);
        return member ? FirestoreClanMappers.memberToMap(member) : null;
      }
      case 'relationships': {
        const rel = db.relationships.find((x) => x.id === id);
        return rel ? FirestoreClanMappers.relationshipToMap(rel) : null;
      }
      case 'tetSchedules': {
        const schedule = db.tetSchedules.find((x) => x.id === id);
        return schedule ? FirestoreClanMappers.tetScheduleToMap(schedule) : null;
      }
      case 'supportRequests': {
        const request = db.supportRequests.find((x) => x.id === id);
        return request ? FirestoreClanMappers.supportRequestToMap(request, uid || request.createdBy) : null;
      }
      case 'knowledge': {
        const item = db.knowledge.find((x) => x.id === id);
        return item ? FirestoreClanMappers.knowledgeToMap(item) : null;
      }
      case 'contributions': {
        const contribution = getContribStore().get().find((x) => x.id === id);
        return contribution ? contributionToMap(contribution, uid || 'local') : null;
      }
    }
  };

  /** pushDocSafely: map bản ghi cục bộ lên Cloud bằng set(merge); chưa đăng nhập/lỗi → im lặng. */
  const onLocalWrite = (collection: Collection | 'contributions', id: string): void => {
    void (async () => {
      try {
        const db = await resolveBackend();
        if (!db) return;
        const uid = getUid();
        if (!uid) return;
        const payload = buildPayload(collection, id, uid);
        if (!payload) return;
        await db.setDoc(CLOUD_COLLECTIONS[collection], id, payload, { merge: true });
      } catch {
        /* runCatching — không làm gián đoạn thao tác cục bộ */
      }
    })();
  };

  /** seedCloudIfEmpty: đẩy dữ liệu khởi tạo lên Cloud nếu Firestore còn trống (chỉ đẩy nếu có quyền). */
  const seedCloudIfEmpty = async (isAdminElder: boolean): Promise<Result<number>> => {
    try {
      const db = await resolveBackend();
      if (!db) throw new Error('Firestore chưa sẵn sàng.');
      const uid = getUid();
      if (!uid) throw new Error('Cần đăng nhập trước khi đồng bộ lên Cloud.');

      let uploadedCount = 0;
      const existingMembers = await db.collection(CLOUD_COLLECTIONS.members).limit(1).get();
      if (existingMembers.length === 0) {
        const batch = db.writeBatch();
        for (const member of initialMembers()) {
          batch.set(CLOUD_COLLECTIONS.members, member.id, FirestoreClanMappers.memberToMap(member), { merge: true });
          uploadedCount++;
        }
        for (const rel of initialRelationships()) {
          batch.set(CLOUD_COLLECTIONS.relationships, rel.id, FirestoreClanMappers.relationshipToMap(rel), { merge: true });
          uploadedCount++;
        }
        for (const schedule of initialTetSchedules()) {
          batch.set(CLOUD_COLLECTIONS.tetSchedules, schedule.id, FirestoreClanMappers.tetScheduleToMap(schedule), { merge: true });
          uploadedCount++;
        }
        for (const request of initialSupportRequests().filter((x) => isAdminElder || x.visibility === 'ALL_CLAN')) {
          batch.set(
            CLOUD_COLLECTIONS.supportRequests,
            request.id,
            FirestoreClanMappers.supportRequestToMap(request, uid),
            { merge: true },
          );
          uploadedCount++;
        }
        if (isAdminElder) {
          for (const knowledge of initialNgoTocKnowledge()) {
            batch.set(CLOUD_COLLECTIONS.knowledge, knowledge.id, FirestoreClanMappers.knowledgeToMap(knowledge), { merge: true });
            uploadedCount++;
          }
        }
        await batch.commit();
      }
      return ok(uploadedCount);
    } catch (err) {
      return fail(err);
    }
  };

  return {
    get isConfigured(): boolean {
<<<<<<< HEAD
      return injected ? firestoreRef !== null : isAbpApiConfigured;
=======
      return injected ? firestoreRef !== null : isCloudConfigured();
>>>>>>> origin/feat/abp-supabase-backend
    },
    start,
    stop,
    onLocalWrite,
    seedCloudIfEmpty,
  };
}
