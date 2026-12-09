/**
 * Test localAgent — định tuyến keyword → tool của PlaceholderClanAiRepository.
 * Dùng fake ClanRepository tối giản port từ LocalRoomClanRepository.kt (ClanRepository.kt),
 * tính toán bằng đúng domain helpers đã có (findMatchingMembers / resolveRelation / nextMemorialOccurrence / seed).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalAgent } from './localAgent';
import type { AgentContext, AiRepository, ClanRepository, RecordedAudio } from '../app/contracts';
import { CATEGORY_LABEL } from '../domain/types';
import type { ChatMessage, ClanDb, Member, MemorialInfo, NgoTocKnowledge, RichCardPayload, UpcomingMemorial } from '../domain/types';
import { findMatchingMembers, normalizeVietnamese, resolveRelation } from '../domain/kinship';
import { formatSolarVietnamese, nextMemorialOccurrence, todaySolarVietnam } from '../domain/lunarCalendar';
import { initialMembers, initialNgoTocKnowledge, initialRelationships, initialSupportRequests, initialTetSchedules } from '../domain/seed';
import { uid } from '../lib/utils';

// ───────────────────────── Fake ClanRepository (port LocalRoomClanRepository.kt) ─────────────────────────

const byGenerationName = (a: Member, b: Member): number =>
  a.generation !== b.generation ? a.generation - b.generation : a.fullName < b.fullName ? -1 : a.fullName > b.fullName ? 1 : 0;

export function makeFakeRepo(): ClanRepository {
  const db: ClanDb = {
    members: initialMembers().sort(byGenerationName),
    relationships: initialRelationships(),
    tetSchedules: initialTetSchedules(),
    supportRequests: initialSupportRequests(),
    knowledge: initialNgoTocKnowledge(),
  };
  const requester = (requesterId: string | null): Member | null => db.members.find((m) => m.id === requesterId) ?? null;

  return {
    db: { get: () => db, set: () => undefined, subscribe: () => () => undefined },
    getUpcomingMemorials(daysAhead: number, requesterId: string | null): UpcomingMemorial[] {
      const today = todaySolarVietnam();
      return db.members
        .filter((m): m is Member & { memorialInfo: MemorialInfo } => m.isDeceased && m.memorialInfo !== null)
        .map((member): UpcomingMemorial => {
          const info = member.memorialInfo;
          const occurrence = nextMemorialOccurrence(info.lunarDay, info.lunarMonth, info.isLeapMonth, today);
          const leapSuffix = info.isLeapMonth ? ' (nhuận)' : '';
          const relation = resolveRelation(requester(requesterId), member, db.members, db.relationships);
          return {
            member,
            relationLabel: relation.suggestedAddressing,
            lunarDateText: `${info.lunarDay}/${info.lunarMonth}${leapSuffix} Âm lịch`,
            solarDateText: formatSolarVietnamese(occurrence.solarDate),
            daysRemaining: occurrence.daysRemaining,
          };
        })
        .filter((item) => item.daysRemaining <= daysAhead)
        .sort((a, b) => a.daysRemaining - b.daysRemaining);
    },
    findMemberAndRelation(queryName: string, requesterId: string | null) {
      return findMatchingMembers(queryName, db.members).map((target) =>
        resolveRelation(requester(requesterId), target, db.members, db.relationships));
    },
    getTetSchedules() {
      return db.tetSchedules;
    },
    createTetSchedule(title, startTimeIso, stops, leaderName) {
      const schedule = { id: `tet_${uid().slice(0, 8)}`, title, startTimeIso, stops, leaderName, participants: [] };
      db.tetSchedules = [...db.tetSchedules, schedule];
      return schedule;
    },
    updateTetRsvp(scheduleId, memberId, memberName, status) {
      const current = db.tetSchedules.find((s) => s.id === scheduleId);
      if (current === undefined) return null;
      const updated = {
        ...current,
        participants: [...current.participants.filter((p) => p.memberId !== memberId), { memberId, memberName, status }],
      };
      db.tetSchedules = db.tetSchedules.map((s) => (s.id === scheduleId ? updated : s));
      return updated;
    },
    searchMentors(topicOrSkill: string) {
      const mentors = db.members.filter((m) => !m.isDeceased && m.isMentorAvailable);
      const normQuery = normalizeVietnamese(topicOrSkill);
      if (normQuery === '' || ['tat ca', 'all', 'mentor', 'tim mentor'].includes(normQuery)) return mentors;
      const tokens = normQuery.split(' ').filter((token) => token.length >= 2);
      return mentors.filter((mentor) => {
        const searchable = normalizeVietnamese(
          [mentor.fullName, mentor.occupation, mentor.location, ...mentor.mentorTags, ...mentor.aliases].join(' '),
        );
        return searchable.includes(normQuery) || tokens.some((token) => searchable.includes(token));
      });
    },
    getSupportRequests(isAdminOrElder: boolean) {
      return isAdminOrElder ? db.supportRequests : db.supportRequests.filter((r) => r.visibility === 'ALL_CLAN');
    },
    createSupportRequest(title, description, visibility, createdBy, createdByName) {
      const request = {
        id: `sup_${uid().slice(0, 8)}`, title, description, visibility, status: 'OPEN' as const,
        createdBy, createdByName, createdAtMillis: Date.now(),
      };
      db.supportRequests = [request, ...db.supportRequests];
      return request;
    },
    toggleSupportRequestResolved(requestId) {
      const current = db.supportRequests.find((r) => r.id === requestId);
      if (current === undefined) return null;
      const updated = { ...current, status: current.status === 'OPEN' ? ('RESOLVED' as const) : ('OPEN' as const) };
      db.supportRequests = db.supportRequests.map((r) => (r.id === requestId ? updated : r));
      return updated;
    },
    upsertMember(member: Member) {
      db.members = db.members.some((m) => m.id === member.id)
        ? db.members.map((m) => (m.id === member.id ? member : m)).sort(byGenerationName)
        : [...db.members, member].sort(byGenerationName);
      return member;
    },
    upsertRelationship(relationship) {
      db.relationships = db.relationships.some((r) => r.id === relationship.id)
        ? db.relationships.map((r) => (r.id === relationship.id ? relationship : r))
        : [...db.relationships, relationship];
      return relationship;
    },
    searchNgoTocHistory(query: string, category: NgoTocKnowledge['category'] | null = null): NgoTocKnowledge[] {
      const filteredByCat = category === null ? db.knowledge : db.knowledge.filter((item) => item.category === category);
      const normQuery = normalizeVietnamese(query);
      if (normQuery === '' || normQuery.includes('nghe lich su ho ngo') || normQuery === 'lich su') return filteredByCat;
      const tokens = normQuery.split(' ').filter((token) => token.length >= 2);
      const scored: { item: NgoTocKnowledge; score: number }[] = [];
      for (const item of filteredByCat) {
        const corpus = normalizeVietnamese(`${item.title} ${item.contentChunk} ${item.keywords.join(' ')} ${CATEGORY_LABEL[item.category]}`);
        let score = 0;
        if (corpus.includes(normQuery)) score += 60;
        for (const token of tokens) {
          if (corpus.includes(token)) score += 15;
        }
        if (score > 0) scored.push({ item, score });
      }
      return scored.sort((a, b) => b.score - a.score).map((entry) => entry.item);
    },
  };
}

// ───────────────────────── Helpers ─────────────────────────

export const ctxFor = (memberId: string | null, isAdminOrElder = false): AgentContext => ({
  activeMember: memberId === null ? null : initialMembers().find((m) => m.id === memberId) ?? null,
  isAdminOrElder,
});

const expectPayload = <T extends RichCardPayload['uiType']>(message: ChatMessage, uiType: T): Extract<RichCardPayload, { uiType: T }> => {
  expect(message.payload.uiType).toBe(uiType);
  return message.payload as Extract<RichCardPayload, { uiType: T }>;
};

describe('localAgent (PlaceholderClanAiRepository)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Chạy processTextQuery qua độ trễ 280ms bằng fake timers. */
  const ask = async (agent: AiRepository, text: string, ctx: AgentContext): Promise<ChatMessage> => {
    const pending = agent.processTextQuery(text, ctx);
    await vi.runAllTimersAsync();
    return pending;
  };

  it('1. "Giỗ sắp tới" → MEMORIAL_CARD quy đổi Âm – Dương lịch', async () => {
    const agent = createLocalAgent(makeFakeRepo());
    const message = await ask(agent, 'Giỗ sắp tới', ctxFor(null));
    const payload = expectPayload(message, 'MEMORIAL_CARD');
    expect(message.isSampleAiOutput).toBe(true);
    expect(payload.memorials.length).toBeGreaterThan(0);
    expect(payload.memorials[0].lunarDateText).toContain('Âm lịch');
    expect(payload.memorials[0].solarDateText).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(message.toolUsed).toBe('get_upcoming_memorials(days_ahead=45)');
  });

  it('2. "Tìm Ông Cuội" → MEMBER_CARD Ngô Văn An với gợi ý xưng hô "Chú Ba"', async () => {
    const agent = createLocalAgent(makeFakeRepo());
    const message = await ask(agent, 'Tìm Ông Cuội', ctxFor('m_anh_minh'));
    const payload = expectPayload(message, 'MEMBER_CARD');
    expect(payload.memberWithRelation.member.fullName).toBe('Ngô Văn An');
    expect(payload.memberWithRelation.suggestedAddressing).toContain('Chú Ba');
    expect(message.toolUsed).toBe('find_member_and_relation(query_name="Ông Cuội")');
  });

  it('3. Hỏi SĐT người không tồn tại → TEXT "Chưa tìm thấy", không suy diễn', async () => {
    const agent = createLocalAgent(makeFakeRepo());
    const message = await ask(agent, 'Số điện thoại của Ngô Không Tồn Tại 999', ctxFor(null));
    expectPayload(message, 'TEXT');
    expect(message.text).toContain('Chưa tìm thấy');
    expect(message.text).toContain('hệ thống không suy diễn tên, vai vế hay số điện thoại');
    expect(message.isSampleAiOutput).toBe(true);
  });

  it('4. "Tìm Mentor xây dựng" → MENTOR_LIST_CARD có Ngô Văn An', async () => {
    const agent = createLocalAgent(makeFakeRepo());
    const message = await ask(agent, 'Tìm Mentor xây dựng', ctxFor(null));
    const payload = expectPayload(message, 'MENTOR_LIST_CARD');
    expect(payload.queryTopic).toBe('Xây dựng');
    expect(payload.mentors.some((mentor) => mentor.fullName === 'Ngô Văn An')).toBe(true);
  });

  it('5. "Nghe lịch sử họ Ngô" → HISTORY_STORY_CARD bắt buộc dòng nguồn ngotoc.vn', async () => {
    const agent = createLocalAgent(makeFakeRepo());
    const message = await ask(agent, 'Nghe lịch sử họ Ngô', ctxFor(null));
    const payload = expectPayload(message, 'HISTORY_STORY_CARD');
    expect(payload.sourceAttribution).toBe('Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)');
    expect(payload.knowledge.sourceUrl.startsWith('https://ngotoc.vn/')).toBe(true);
    expect(message.speechText).toContain('Nguồn: Hội đồng Họ Ngô Việt Nam, ngotoc.vn.');
  });

  it('6. Vòng tròn hỗ trợ: admin thấy CORE_ELDERS_ONLY, thành viên thường chỉ ALL_CLAN', async () => {
    const agent = createLocalAgent(makeFakeRepo());
    const adminMessage = await ask(agent, 'Xem vòng tròn hỗ trợ', ctxFor(null, true));
    const adminPayload = expectPayload(adminMessage, 'SUPPORT_CARD');
    expect(adminPayload.requests.some((request) => request.visibility === 'CORE_ELDERS_ONLY')).toBe(true);
    expect(adminMessage.toolUsed).toBe('get_support_requests');

    const memberMessage = await ask(agent, 'Xem vòng tròn hỗ trợ', ctxFor(null, false));
    const memberPayload = expectPayload(memberMessage, 'SUPPORT_CARD');
    expect(memberPayload.requests.length).toBeGreaterThan(0);
    expect(memberPayload.requests.every((request) => request.visibility === 'ALL_CLAN')).toBe(true);
  });

  it('7. Tạo yêu cầu hỗ trợ "chỉ bô lão" → CONFIRM_WRITE_CARD PENDING, chưa ghi DB', async () => {
    const repo = makeFakeRepo();
    const agent = createLocalAgent(repo);
    const message = await ask(agent, 'Tạo yêu cầu hỗ trợ chỉ bô lão: Sửa cổng Từ đường', ctxFor(null));
    const payload = expectPayload(message, 'CONFIRM_WRITE_CARD');
    expect(payload.state).toBe('PENDING');
    expect(payload.action.kind).toBe('CreateSupportRequest');
    if (payload.action.kind === 'CreateSupportRequest') {
      expect(payload.action.visibility).toBe('CORE_ELDERS_ONLY');
      expect(payload.action.title).toBe('Sửa cổng Từ đường');
      expect(payload.action.description).toBe('Sửa cổng Từ đường');
    }
    // Human-in-the-Loop: chưa bấm Xác nhận lưu → repo chưa thêm yêu cầu mới
    expect(repo.getSupportRequests(true)).toHaveLength(2);
    expect(message.toolUsed).toBe('create_support_request (chờ xác nhận)');
  });

  it('8. "Tạo lịch chúc Tết sáng Mùng 3 nhánh Nghệ An" → CONFIRM_WRITE_CARD', async () => {
    const agent = createLocalAgent(makeFakeRepo());
    const message = await ask(agent, 'Tạo lịch chúc Tết sáng Mùng 3 nhánh Nghệ An', ctxFor(null));
    const payload = expectPayload(message, 'CONFIRM_WRITE_CARD');
    expect(payload.state).toBe('PENDING');
    if (payload.action.kind === 'CreateTetSchedule') {
      expect(payload.action.title).toBe('sáng Mùng 3 nhánh Nghệ An');
      expect(payload.action.startTimeIso).toBe('14:30 • Chiều Mùng 1 Tết (06/02/2027)');
      expect(payload.action.stops).toHaveLength(3);
      expect(payload.action.leaderName).toBe('Ngô Đức Minh');
    } else {
      expect.unreachable('Phải là nhánh CreateTetSchedule');
    }
  });

  it('9. "Thêm thành viên: Ngô Gia Bảo, 0912998877" → CONFIRM_WRITE_CARD trích đúng SĐT', async () => {
    const agent = createLocalAgent(makeFakeRepo());
    const message = await ask(agent, 'Thêm thành viên: Ngô Gia Bảo, 0912998877', ctxFor(null));
    const payload = expectPayload(message, 'CONFIRM_WRITE_CARD');
    expect(payload.action.kind).toBe('UpsertMember');
    if (payload.action.kind === 'UpsertMember') {
      expect(payload.action.fullName).toBe('Ngô Gia Bảo');
      expect(payload.action.phone).toBe('0912998877');
      expect(payload.action.generation).toBe(5);
      expect(payload.action.aliases).toEqual(['Cháu Bảo']);
    }
  });

  it('10. processVoiceAudio → thông báo trung thực .m4a + Firebase AI Logic', async () => {
    const agent = createLocalAgent(makeFakeRepo());
    const audio: RecordedAudio = {
      blob: new Blob([new Uint8Array(20_480)], { type: 'audio/mp4' }),
      durationMillis: 5_200,
      mimeType: 'audio/mp4',
      sizeBytes: 20_480,
    };
    const pending = agent.processVoiceAudio(audio, ctxFor(null));
    await vi.runAllTimersAsync();
    const message = await pending;
    expect(message.text).toContain('.m4a');
    expect(message.text).toContain('Firebase AI Logic');
    expect(message.text).toContain('(5.2s • 20 KB)');
    expect(message.speechText).toContain('dài 5.2 giây');
    expect(message.toolUsed).toBe('voice_m4a_capture (chờ Firebase AI Logic)');
    expect(message.isSampleAiOutput).toBe(true);
  });
});
