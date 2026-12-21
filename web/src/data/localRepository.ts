/**
 * Kho dữ liệu cục bộ thay cho Room SQLite — port của LocalRoomClanRepository.kt + NgoTocDao.kt.
 * Cả sổ gia phả nằm trong một Store<ClanDb>; mỗi lần ghi → cập nhật store + persist JSON
 * xuống localStorage (khóa `ngotoc.db.v1`), sắp xếp ổn định đúng thứ tự query của DAO.
 */
import { STORAGE_KEYS, type ClanRepository } from '../app/contracts';
import {
  findMatchingMembers,
  normalizeVietnamese,
  resolveRelation,
} from '../domain/kinship';
import {
  formatSolarVietnamese,
  nextMemorialOccurrence,
  todaySolarVietnam,
} from '../domain/lunarCalendar';
import { createStore, type Store } from '../lib/store';
import { uid } from '../lib/utils';
import {
  initialMembers,
  initialNgoTocKnowledge,
  initialRelationships,
  initialSupportRequests,
  initialTetSchedules,
  SAMPLE_SEED_IDS,
} from '../domain/seed';
import { CATEGORY_LABEL } from '../domain/types';
import type {
  ClanDb,
  KnowledgeCategory,
  Member,
  MemberWithRelation,
  MemorialInfo,
  NgoTocKnowledge,
  Relationship,
  RsvpStatus,
  SupportRequest,
  SupportVisibility,
  TetParticipant,
  TetSchedule,
  UpcomingMemorial,
} from '../domain/types';

const safeLocalStorage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** So sánh chuỗi theo code-unit (không localeCompare) — khớp collation BINARY của SQLite. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Thứ tự đọc của NgoTocDao: members (generation, fullName), tet (startTimeIso), support (createdAtMillis DESC); knowledge giữ nguyên. */
function sortDb(db: ClanDb): ClanDb {
  return {
    ...db,
    members: [...db.members].sort((a, b) => a.generation - b.generation || cmp(a.fullName, b.fullName)),
    tetSchedules: [...db.tetSchedules].sort((a, b) => cmp(a.startTimeIso, b.startTimeIso)),
    supportRequests: [...db.supportRequests].sort((a, b) => b.createdAtMillis - a.createdAtMillis),
  };
}

/** Loại bỏ toàn bộ dữ liệu gia phả mẫu (giữ lại tri thức công khai Tầng 1 ngotoc.vn). */
function stripSampleSeedData(db: ClanDb): { db: ClanDb; changed: boolean } {
  const members = db.members.filter((m) => !SAMPLE_SEED_IDS.members.has(m.id));
  const relationships = db.relationships.filter(
    (r) =>
      !SAMPLE_SEED_IDS.relationships.has(r.id) &&
      !SAMPLE_SEED_IDS.members.has(r.fromMemberId) &&
      !SAMPLE_SEED_IDS.members.has(r.toMemberId),
  );
  const tetSchedules = db.tetSchedules.filter((t) => !SAMPLE_SEED_IDS.tetSchedules.has(t.id));
  const supportRequests = db.supportRequests.filter((s) => !SAMPLE_SEED_IDS.supportRequests.has(s.id));
  const changed =
    members.length !== db.members.length ||
    relationships.length !== db.relationships.length ||
    tetSchedules.length !== db.tetSchedules.length ||
    supportRequests.length !== db.supportRequests.length;
  return { db: { ...db, members, relationships, tetSchedules, supportRequests }, changed };
}

/** ensureSeeded của Kotlin: đọc JSON đã lưu (lỗi → bỏ); tự dọn dữ liệu mẫu khi có dữ liệu thật hoặc nối ABP. */
function loadDb(storage: Storage | null, seedSampleData: boolean): ClanDb {
  let saved: Partial<ClanDb> | null = null;
  try {
    const raw = storage?.getItem(STORAGE_KEYS.db);
    if (raw) saved = JSON.parse(raw) as Partial<ClanDb>;
  } catch {
    saved = null;
  }
  let db: ClanDb = {
    members: saved?.members ?? [],
    relationships: saved?.relationships ?? [],
    tetSchedules: saved?.tetSchedules ?? [],
    supportRequests: saved?.supportRequests ?? [],
    knowledge: saved?.knowledge ?? [],
  };
  const hasRealLocalData =
    db.members.some((m) => !SAMPLE_SEED_IDS.members.has(m.id)) ||
    db.relationships.some((r) => !SAMPLE_SEED_IDS.relationships.has(r.id));

  if (!seedSampleData || hasRealLocalData) {
    const cleaned = stripSampleSeedData(db);
    db = cleaned.db;
    if (cleaned.changed && storage) {
      try {
        storage.setItem(STORAGE_KEYS.db, JSON.stringify(sortDb(db)));
      } catch {
        // Ignored — hết quota / chế độ riêng tư
      }
    }
  } else if (db.members.length === 0) {
    db.members = initialMembers();
    db.relationships = initialRelationships();
    db.tetSchedules = initialTetSchedules();
    db.supportRequests = initialSupportRequests();
  }
  if (db.knowledge.length === 0) db.knowledge = initialNgoTocKnowledge();
  return sortDb(db);
}

export function createLocalRepository(
  storage: Storage | null = safeLocalStorage(),
  opts?: { seedSampleData?: boolean },
): ClanRepository {
  const seedSampleData = opts?.seedSampleData ?? true;
  const db: Store<ClanDb> = createStore<ClanDb>(loadDb(storage, seedSampleData));

  const persist = (): void => {
    try {
      storage?.setItem(STORAGE_KEYS.db, JSON.stringify(db.get()));
    } catch {
      // Ghi bất đồng bộ an toàn — hết quota / chế độ riêng tư không được làm vỡ ứng dụng
    }
  };

  const commit = (patch: Partial<ClanDb>): void => {
    db.set(sortDb({ ...db.get(), ...patch }));
    persist();
  };

  return {
    db,
    persist,

    getUpcomingMemorials(daysAhead: number, requesterId: string | null): UpcomingMemorial[] {
      const { members, relationships } = db.get();
      const requester = members.find((m) => m.id === requesterId) ?? null;
      const today = todaySolarVietnam();
      return members
        .filter((m): m is Member & { memorialInfo: MemorialInfo } => m.isDeceased && m.memorialInfo !== null)
        .map((member) => {
          const info = member.memorialInfo;
          const occurrence = nextMemorialOccurrence(info.lunarDay, info.lunarMonth, info.isLeapMonth, today);
          const leapSuffix = info.isLeapMonth ? ' (nhuận)' : '';
          const relation = resolveRelation(requester, member, members, relationships);
          return {
            member,
            relationLabel: relation.suggestedAddressing,
            lunarDateText: `${info.lunarDay}/${info.lunarMonth}${leapSuffix} Âm lịch`,
            solarDateText: formatSolarVietnamese(occurrence.solarDate),
            daysRemaining: occurrence.daysRemaining,
          };
        })
        .filter((memorial) => memorial.daysRemaining <= daysAhead)
        .sort((a, b) => a.daysRemaining - b.daysRemaining);
    },

    findMemberAndRelation(queryName: string, requesterId: string | null): MemberWithRelation[] {
      const { members, relationships } = db.get();
      const requester = members.find((m) => m.id === requesterId) ?? null;
      return findMatchingMembers(queryName, members).map((target) =>
        resolveRelation(requester, target, members, relationships),
      );
    },

    getTetSchedules(): TetSchedule[] {
      return db.get().tetSchedules;
    },

    createTetSchedule(title: string, startTimeIso: string, stops: string[], leaderName: string): TetSchedule {
      const schedule: TetSchedule = {
        id: `tet_${uid().slice(0, 8)}`,
        title,
        startTimeIso,
        stops,
        leaderName,
        participants: [],
      };
      commit({ tetSchedules: [...db.get().tetSchedules, schedule] });
      return schedule;
    },

    updateTetRsvp(scheduleId: string, memberId: string, memberName: string, status: RsvpStatus): TetSchedule | null {
      const current = db.get().tetSchedules.find((s) => s.id === scheduleId);
      if (!current) return null;
      const participant: TetParticipant = { memberId, memberName, status };
      const updated: TetSchedule = {
        ...current,
        participants: [...current.participants.filter((p) => p.memberId !== memberId), participant],
      };
      commit({ tetSchedules: db.get().tetSchedules.map((s) => (s.id === scheduleId ? updated : s)) });
      return updated;
    },

    searchMentors(topicOrSkill: string): Member[] {
      const mentors = db.get().members.filter((m) => !m.isDeceased && m.isMentorAvailable);
      const normQuery = normalizeVietnamese(topicOrSkill);
      if (normQuery === '' || ['tat ca', 'all', 'mentor', 'tim mentor'].includes(normQuery)) return mentors;
      const tokens = normQuery.split(' ').filter((t) => t.length >= 2);
      return mentors.filter((mentor) => {
        const searchable = normalizeVietnamese(
          [mentor.fullName, mentor.occupation, mentor.location, ...mentor.mentorTags, ...mentor.aliases].join(' '),
        );
        return searchable.includes(normQuery) || tokens.some((t) => searchable.includes(t));
      });
    },

    getSupportRequests(isAdminOrElder: boolean): SupportRequest[] {
      const all = db.get().supportRequests;
      return isAdminOrElder ? all : all.filter((r) => r.visibility === 'ALL_CLAN');
    },

    createSupportRequest(
      title: string,
      description: string,
      visibility: SupportVisibility,
      createdBy: string,
      createdByName: string,
    ): SupportRequest {
      const request: SupportRequest = {
        id: `sup_${uid().slice(0, 8)}`,
        title,
        description,
        visibility,
        status: 'OPEN',
        createdBy,
        createdByName,
        createdAtMillis: Date.now(),
      };
      commit({ supportRequests: [...db.get().supportRequests, request] });
      return request;
    },

    toggleSupportRequestResolved(requestId: string): SupportRequest | null {
      const current = db.get().supportRequests.find((r) => r.id === requestId);
      if (!current) return null;
      const updated: SupportRequest = { ...current, status: current.status === 'OPEN' ? 'RESOLVED' : 'OPEN' };
      commit({ supportRequests: db.get().supportRequests.map((r) => (r.id === requestId ? updated : r)) });
      return updated;
    },

    upsertMember(member: Member): Member {
      commit({ members: [...db.get().members.filter((m) => m.id !== member.id), member] });
      return member;
    },

    upsertRelationship(relationship: Relationship): Relationship {
      const existing = db.get().relationships;
      commit({
        relationships: existing.some((r) => r.id === relationship.id)
          ? existing.map((r) => (r.id === relationship.id ? relationship : r))
          : [...existing, relationship],
      });
      return relationship;
    },

    /** Tầng 1 (Public RAG) — tách biệt hoàn toàn khỏi Tầng 2, không bao giờ lộ dữ liệu chi họ. */
    searchNgoTocHistory(query: string, category?: KnowledgeCategory | null): NgoTocKnowledge[] {
      const all = db.get().knowledge;
      const filteredByCat = category == null ? all : all.filter((item) => item.category === category);
      const normQuery = normalizeVietnamese(query);
      if (normQuery === '' || normQuery.includes('nghe lich su ho ngo') || normQuery === 'lich su') {
        return filteredByCat;
      }
      const tokens = normQuery.split(' ').filter((t) => t.length >= 2);
      return filteredByCat
        .map((item) => {
          const corpus = normalizeVietnamese(
            `${item.title} ${item.contentChunk} ${item.keywords.join(' ')} ${CATEGORY_LABEL[item.category]}`,
          );
          let score = 0;
          if (corpus.includes(normQuery)) score += 60;
          for (const token of tokens) {
            if (corpus.includes(token)) score += 15;
          }
          return { item, score };
        })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.item);
    },
  };
}
