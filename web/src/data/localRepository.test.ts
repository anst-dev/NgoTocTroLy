import { STORAGE_KEYS } from '../app/contracts';
import { describe, expect, it } from 'vitest';
import { createLocalRepository } from './localRepository';

// localStorage do jsdom cung cấp; src/test/setup.ts xóa sau mỗi test → mỗi repo mới là seed sạch.
const freshRepo = () => createLocalRepository();

describe('localRepository — seed & thứ tự DAO Room', () => {
  it('seed đủ 10 members / 12 relationships / 2 tet / 2 support / 5 knowledge, sort đúng', () => {
    const db = freshRepo().db.get();
    expect(db.members).toHaveLength(10);
    expect(db.relationships).toHaveLength(12);
    expect(db.tetSchedules).toHaveLength(2);
    expect(db.supportRequests).toHaveLength(2);
    expect(db.knowledge).toHaveLength(5);
    // members sort (generation tăng, fullName tăng): Đời 1 đầu tiên là "Ngô Đình Khôi"
    expect(db.members[0].fullName).toBe('Ngô Đình Khôi');
    expect(db.members[0].generation).toBe(1);
    for (let i = 1; i < db.members.length; i++) {
      expect(db.members[i].generation).toBeGreaterThanOrEqual(db.members[i - 1].generation);
      if (db.members[i].generation === db.members[i - 1].generation) {
        expect(db.members[i].fullName >= db.members[i - 1].fullName).toBe(true);
      }
    }
    // supportRequests sort createdAtMillis GIẢM → đầu tiên là yêu cầu mới nhất (sup_1)
    expect(db.supportRequests[0].id).toBe('sup_1');
    expect(db.supportRequests[0].createdAtMillis).toBeGreaterThan(db.supportRequests[1].createdAtMillis);
    // tetSchedules sort startTimeIso tăng
    expect(db.tetSchedules[0].startTimeIso <= db.tetSchedules[1].startTimeIso).toBe(true);
  });
});

describe('getUpcomingMemorials', () => {
  it('lọc theo daysAhead, sort daysRemaining tăng, nhãn Âm/Dương lịch đúng định dạng', () => {
    const repo = freshRepo();
    const memorials = repo.getUpcomingMemorials(45, 'm_anh_minh');
    expect(memorials.length).toBeGreaterThan(0);
    for (let i = 1; i < memorials.length; i++) {
      expect(memorials[i].daysRemaining).toBeGreaterThanOrEqual(memorials[i - 1].daysRemaining);
    }
    expect(memorials.every((m) => m.daysRemaining >= 0 && m.daysRemaining <= 45)).toBe(true);
    expect(memorials[0].lunarDateText).toContain('Âm lịch');
    expect(memorials[0].solarDateText).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(memorials.every((m) => m.relationLabel.length > 0)).toBe(true);
  });
});

describe('findMemberAndRelation', () => {
  it('"Ông Cuội" → Ngô Văn An đứng đầu với xưng hô "Gọi bằng Chú Ba"', () => {
    const matches = freshRepo().findMemberAndRelation('Ông Cuội', 'm_anh_minh');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].member.id).toBe('m_chu_ba');
    expect(matches[0].suggestedAddressing).toBe('Gọi bằng Chú Ba');
  });
});

describe('searchMentors', () => {
  it('"y tế" có Ngô Thị Mai; chuỗi rỗng trả đủ 6 mentor', () => {
    const repo = freshRepo();
    const yTe = repo.searchMentors('y tế');
    expect(yTe.some((m) => m.fullName === 'Ngô Thị Mai')).toBe(true);
    expect(repo.searchMentors('')).toHaveLength(6);
  });
});

describe('getSupportRequests — 2 tầng tách biệt', () => {
  it('thành viên thường chỉ thấy ALL_CLAN, admin/Bô lão thấy đủ', () => {
    const repo = freshRepo();
    const memberView = repo.getSupportRequests(false);
    expect(memberView).toHaveLength(1);
    expect(memberView.every((r) => r.visibility === 'ALL_CLAN')).toBe(true);
    expect(repo.getSupportRequests(true)).toHaveLength(2);
  });
});

describe('updateTetRsvp — persist qua localStorage', () => {
  it('repo mới đọc cùng storage giữ trạng thái RSVP', () => {
    const repo = freshRepo();
    const updated = repo.updateTetRsvp('tet_mung1', 'm_co_ut', 'Cô Út Mai', 'JOINED');
    expect(updated?.participants.filter((p) => p.memberId === 'm_co_ut')).toHaveLength(1);
    const reloaded = freshRepo();
    const schedule = reloaded.getTetSchedules().find((s) => s.id === 'tet_mung1');
    expect(schedule?.participants.some((p) => p.memberId === 'm_co_ut' && p.status === 'JOINED')).toBe(true);
    expect(schedule?.participants).toHaveLength(5);
  });
});

describe('toggleSupportRequestResolved', () => {
  it('đổi OPEN ↔ RESOLVED, id lạ trả null', () => {
    const repo = freshRepo();
    expect(repo.toggleSupportRequestResolved('sup_1')?.status).toBe('RESOLVED');
    expect(repo.toggleSupportRequestResolved('sup_1')?.status).toBe('OPEN');
    expect(repo.toggleSupportRequestResolved('sup_missing')).toBeNull();
  });
});

describe('searchNgoTocHistory — Tầng 1 không lộ Tầng 2', () => {
  it('"Ngô Quyền" chấm điểm đúng đầu tiên; số điện thoại Tầng 2 trả rỗng', () => {
    const repo = freshRepo();
    const hits = repo.searchNgoTocHistory('Ngô Quyền');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].id).toBe('k_lich_su_ngo_quyen');
    // SĐT Tầng 2 (Ngô Văn An) không bao giờ khớp tri thức công khai
    expect(repo.searchNgoTocHistory('0912345603')).toEqual([]);
  });
});

describe('upsertMember — chèn đúng vị trí sau khi sort lại', () => {
  it('thành viên Đời 5 mới rơi vào đầu nhóm Đời 5', () => {
    const repo = freshRepo();
    repo.upsertMember({
      id: 'm_moi',
      fullName: 'Ngô Bảo Long',
      aliases: [],
      generation: 5,
      isDeceased: false,
      avatarUrl: '',
      phone: '',
      zaloLink: '',
      location: 'Hà Nội',
      occupation: 'Học sinh',
      mentorTags: [],
      isMentorAvailable: false,
      memorialInfo: null,
    });
    const members = repo.db.get().members;
    expect(members).toHaveLength(11);
    expect(members[8].id).toBe('m_moi');
    expect(members[9].fullName).toBe('Ngô Quang Nam');
    // persist: repo mới cùng storage vẫn thấy
    expect(freshRepo().db.get().members.some((m) => m.id === 'm_moi')).toBe(true);
    // JSON ghi đúng khóa db
    expect(() => JSON.parse(localStorage.getItem(STORAGE_KEYS.db) ?? '')).not.toThrow();
  });
});

describe('seedSampleData & tự dọn dữ liệu mẫu bị trộn lẫn', () => {
  it('seedSampleData: false khởi tạo rỗng members/relationships/tet/support, giữ 5 tri thức ngotoc.vn', () => {
    const db = createLocalRepository(localStorage, { seedSampleData: false }).db.get();
    expect(db.members).toHaveLength(0);
    expect(db.relationships).toHaveLength(0);
    expect(db.tetSchedules).toHaveLength(0);
    expect(db.supportRequests).toHaveLength(0);
    expect(db.knowledge).toHaveLength(5);
  });

  it.each([false, true])(
    'localStorage trộn dữ liệu thật (m_ngo_sy_*) + mẫu (m_cu_to, r1) → tự xóa sạch mẫu & ghi đè localStorage (seedSampleData=%s)',
    (seedSampleData) => {
      localStorage.setItem(
        STORAGE_KEYS.db,
        JSON.stringify({
          members: [
            { id: 'm_cu_to', fullName: 'Ngô Đình Khôi', aliases: [], generation: 1, isDeceased: true, avatarUrl: '', phone: '', zaloLink: '', location: '', occupation: '', mentorTags: [], isMentorAvailable: false, memorialInfo: null },
            { id: 'm_ong_noi', fullName: 'Ngô Văn Phúc', aliases: [], generation: 2, isDeceased: true, avatarUrl: '', phone: '', zaloLink: '', location: '', occupation: '', mentorTags: [], isMentorAvailable: false, memorialInfo: null },
            { id: 'm_anh_minh', fullName: 'Ngô Đức Minh', aliases: [], generation: 4, isDeceased: false, avatarUrl: '', phone: '', zaloLink: '', location: '', occupation: '', mentorTags: [], isMentorAvailable: false, memorialInfo: null },
            { id: 'm_ngo_sy_nhuong', fullName: 'Ngô Sỹ Nhường', aliases: [], generation: 1, isDeceased: false, avatarUrl: '', phone: '', zaloLink: '', location: '', occupation: '', mentorTags: [], isMentorAvailable: false, memorialInfo: null },
            { id: 'm_ngo_sy_binh', fullName: 'Ngô Sỹ Bình', aliases: [], generation: 2, isDeceased: false, avatarUrl: '', phone: '', zaloLink: '', location: '', occupation: '', mentorTags: [], isMentorAvailable: false, memorialInfo: null },
          ],
          relationships: [
            { id: 'r1', fromMemberId: 'm_ong_noi', toMemberId: 'm_cu_to', relationType: 'FATHER' },
            { id: 'r_binh_nhuong', fromMemberId: 'm_ngo_sy_binh', toMemberId: 'm_ngo_sy_nhuong', relationType: 'FATHER' },
            { id: 'r_mixed', fromMemberId: 'm_ngo_sy_binh', toMemberId: 'm_cu_to', relationType: 'FATHER' },
          ],
          tetSchedules: [{ id: 'tet_mung1', title: 'Mẫu', startTimeIso: '', stops: [], leaderName: '', participants: [] }],
          supportRequests: [{ id: 'sup_1', title: 'Mẫu', description: '', visibility: 'ALL_CLAN', status: 'OPEN', createdBy: '', createdByName: '', createdAtMillis: 1 }],
          knowledge: [],
        }),
      );

      const repo = createLocalRepository(localStorage, { seedSampleData });
      const db = repo.db.get();
      expect(db.members.map((m) => m.id)).toEqual(['m_ngo_sy_nhuong', 'm_ngo_sy_binh']);
      expect(db.relationships.map((r) => r.id)).toEqual(['r_binh_nhuong']);
      expect(db.tetSchedules).toHaveLength(0);
      expect(db.supportRequests).toHaveLength(0);
      expect(db.knowledge).toHaveLength(5);

      const persisted = JSON.parse(localStorage.getItem(STORAGE_KEYS.db) ?? '{}') as {
        members: Array<{ id: string }>;
        relationships: Array<{ id: string }>;
      };
      expect(persisted.members.map((m) => m.id)).toEqual(['m_ngo_sy_nhuong', 'm_ngo_sy_binh']);
      expect(persisted.relationships.map((r) => r.id)).toEqual(['r_binh_nhuong']);
    },
  );
});
