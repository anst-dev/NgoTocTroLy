import { describe, it, expect } from 'vitest';
import {
  initialMembers,
  initialNgoTocKnowledge,
  initialRelationships,
  initialSupportRequests,
  initialTetSchedules,
} from './seed';
import { nextMemorialOccurrence } from './lunarCalendar';
import type { MemorialInfo, Member } from './types';

const members = initialMembers();

const findMember = (id: string): Member => {
  const found = members.find((m) => m.id === id);
  if (!found) throw new Error(`Thiếu thành viên ${id} trong seed`);
  return found;
};

const memorialOf = (id: string): MemorialInfo => {
  const info = findMember(id).memorialInfo;
  if (!info) throw new Error(`Thiếu ngày giỗ cho ${id}`);
  return info;
};

describe('seed', () => {
  it('đúng số lượng phần tử và đủ 5 đời', () => {
    expect(members).toHaveLength(10);
    expect(initialRelationships()).toHaveLength(12);
    expect(initialTetSchedules()).toHaveLength(2);
    expect(initialSupportRequests()).toHaveLength(2);
    expect(initialNgoTocKnowledge()).toHaveLength(5);
    expect([...new Set(members.map((m) => m.generation))].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });

  it('mọi quan hệ trỏ tới thành viên tồn tại', () => {
    const ids = new Set(members.map((m) => m.id));
    initialRelationships().forEach((rel) => {
      expect(ids.has(rel.fromMemberId)).toBe(true);
      expect(ids.has(rel.toMemberId)).toBe(true);
    });
  });

  it('tri thức tầng 1 luôn dẫn nguồn ngotoc.vn', () => {
    initialNgoTocKnowledge().forEach((item) => {
      expect(item.sourceUrl.startsWith('https://ngotoc.vn/')).toBe(true);
    });
  });

  it('thành viên đã khuất đều có ngày giỗ Âm lịch hợp lệ', () => {
    members
      .filter((m) => m.isDeceased)
      .forEach((m) => {
        const info = m.memorialInfo;
        if (!info) throw new Error(`Thiếu memorialInfo cho ${m.id}`);
        expect(info.lunarDay).toBeGreaterThanOrEqual(1);
        expect(info.lunarDay).toBeLessThanOrEqual(30);
        expect(info.lunarMonth).toBeGreaterThanOrEqual(1);
        expect(info.lunarMonth).toBeLessThanOrEqual(12);
      });
  });

  it('chốt nguyên văn dữ liệu then chốt giống ClanSeedData.kt', () => {
    const anhMinh = findMember('m_anh_minh');
    expect(anhMinh.fullName).toBe('Ngô Đức Minh');
    expect(anhMinh.phone).toBe('0904556677');
    expect(anhMinh.generation).toBe(4);
    expect(findMember('m_chu_ba').aliases).toEqual(['Chú Ba', 'Ông Cuội', 'Chú An']);
    expect(initialNgoTocKnowledge()[0]?.title).toBe('Đức Vương Ngô Quyền và chiến thắng Bạch Đằng năm 938');
    expect(initialTetSchedules()[0]?.startTimeIso).toBe('08:00 • Sáng Mùng 1 Tết (06/02/2027)');
  });

  it('2 ngày giỗ mẫu tính động luôn rơi vào tương lai gần', () => {
    const ongNoiInfo = memorialOf('m_ong_noi');
    const cuToInfo = memorialOf('m_cu_to');
    const ongNoiOccurrence = nextMemorialOccurrence(ongNoiInfo.lunarDay, ongNoiInfo.lunarMonth, ongNoiInfo.isLeapMonth);
    const cuToOccurrence = nextMemorialOccurrence(cuToInfo.lunarDay, cuToInfo.lunarMonth, cuToInfo.isLeapMonth);
    expect(ongNoiOccurrence.daysRemaining).toBeGreaterThanOrEqual(4);
    expect(ongNoiOccurrence.daysRemaining).toBeLessThanOrEqual(40);
    expect(cuToOccurrence.daysRemaining).toBeGreaterThanOrEqual(17);
    expect(cuToOccurrence.daysRemaining).toBeLessThanOrEqual(55);
  });
});
