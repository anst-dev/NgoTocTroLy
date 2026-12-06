import { describe, it, expect } from 'vitest';
import { findMatchingMembers, normalizeVietnamese, resolveRelation } from './kinship';
import { initialMembers, initialRelationships } from './seed';
import type { Member, Relationship } from './types';

const members = initialMembers();
const relationships = initialRelationships();

const byId = (id: string): Member => {
  const found = members.find((m) => m.id === id);
  if (!found) throw new Error(`Thiếu thành viên ${id} trong seed`);
  return found;
};

describe('kinship', () => {
  it('normalizeVietnamese: bỏ dấu, đ→d, gộp khoảng trắng', () => {
    expect(normalizeVietnamese('Ngô Văn An')).toBe('ngo van an');
    expect(normalizeVietnamese('Đường Lâm')).toBe('duong lam');
    expect(normalizeVietnamese('  Lê   Thị ')).toBe('le thi');
    expect(normalizeVietnamese('Ngô Sĩ Liên')).toBe('ngo si lien');
  });

  it('findMatchingMembers: khớp tên và biệt danh, loại trừ chỉ-họ', () => {
    expect(findMatchingMembers('Chú Ba', members)[0]?.id).toBe('m_chu_ba');
    expect(findMatchingMembers('Ông Cuội', members)[0]?.id).toBe('m_chu_ba');
    expect(findMatchingMembers('Cháu Lan', members)[0]?.id).toBe('m_chau_lan');
    expect(findMatchingMembers('Cô Út', members)[0]?.id).toBe('m_co_ut');
    expect(findMatchingMembers('Tìm Chú Ba', members).map((m) => m.fullName)).toContain('Ngô Văn An');
    expect(findMatchingMembers('Ngô', members)).toEqual([]);
    expect(findMatchingMembers('Ngô Không Tồn Tại 999', members)).toEqual([]);
    expect(findMatchingMembers('', members)).toEqual([]);
  });

  it('resolveRelation: vai vế theo đồ thị với requester mặc định Anh Minh (Đời 4)', () => {
    const anhMinh = byId('m_anh_minh');

    const bacCa = resolveRelation(anhMinh, byId('m_bac_ca'), members, relationships);
    expect(bacCa.suggestedAddressing).toBe('Gọi bằng Bố / Cha');
    expect(bacCa.relationSummary).toBe('Cha ruột của Ngô Đức Minh (Đời 3).');

    expect(resolveRelation(anhMinh, byId('m_ong_noi'), members, relationships).suggestedAddressing).toBe(
      'Gọi bằng Ông / Bà nội (Ông Nội)',
    );
    expect(resolveRelation(anhMinh, byId('m_cu_to'), members, relationships).suggestedAddressing).toBe(
      'Gọi bằng Cụ Tổ (Cụ Tổ Đời 1)',
    );
    expect(resolveRelation(anhMinh, byId('m_chau_nam'), members, relationships).suggestedAddressing).toBe('Gọi bằng Con');
    expect(resolveRelation(anhMinh, byId('m_chi_huong'), members, relationships).suggestedAddressing).toBe(
      'Xưng hô Anh/Chị/Em (Chị Hương)',
    );
    expect(resolveRelation(byId('m_ong_noi'), byId('m_ba_noi'), members, relationships).suggestedAddressing).toBe('Vợ / Chồng');
    expect(resolveRelation(null, byId('m_chau_lan'), members, relationships).suggestedAddressing).toBe('Thành viên Đời thứ 5');
    expect(resolveRelation(byId('m_chau_lan'), byId('m_chau_lan'), members, relationships).suggestedAddressing).toBe('Chính bạn');
    // r3: from=m_bac_ca → to=m_ong_noi FATHER (con → cha): Bác Cả nhìn cha ruột của mình
    const bacCaVsOngNoi = resolveRelation(byId('m_bac_ca'), byId('m_ong_noi'), members, relationships);
    expect(bacCaVsOngNoi.suggestedAddressing).toBe('Gọi bằng Bố / Cha');
    expect(bacCaVsOngNoi.relationSummary).toBe('Cha ruột của Ngô Văn Hùng (Đời 2).');
    // Chiều ngược lại: Ông Nội nhìn con trai (directFromTarget FATHER)
    expect(resolveRelation(byId('m_ong_noi'), byId('m_bac_ca'), members, relationships).suggestedAddressing).toBe('Gọi bằng Con');
  });

  it('resolveRelation: anh/chị/em ruột khi chung cha/mẹ', () => {
    const fakeChild: Member = {
      ...byId('m_anh_minh'),
      id: 'm_em_ruot_test',
      fullName: 'Ngô Test Em',
      aliases: ['Em Test'],
      generation: 4,
    };
    const allMembers = [...members, fakeChild];
    const allRelationships: Relationship[] = [
      ...relationships,
      { id: 'r_test_em', fromMemberId: 'm_em_ruot_test', toMemberId: 'm_bac_ca', relationType: 'FATHER' },
    ];
    const result = resolveRelation(byId('m_anh_minh'), fakeChild, allMembers, allRelationships);
    expect(result.suggestedAddressing).toContain('Anh/Chị/Em ruột');
    expect(result.relationSummary).toBe('Cùng bậc Đời 4, chung cha/mẹ với Ngô Đức Minh.');
  });
});
