/**
 * Chuẩn hóa tiếng Việt, tìm thành viên theo tên/biệt danh và suy luận vai vế xưng hô
 * theo đồ thị quan hệ gia phả — port của domain/util/KinshipResolver.kt.
 */
import type { Member, MemberWithRelation, Relationship } from './types';

const todo = (name: string) => new Error(`Chưa triển khai: ${name}`);

/** Unicode NFD → bỏ dấu → 'đ' thành 'd', chữ thường, gộp khoảng trắng. */
export function normalizeVietnamese(_input: string): string {
  throw todo('normalizeVietnamese');
}

/** Tìm thành viên khớp cả full_name và aliases (không phân biệt dấu), trả theo điểm giảm dần. */
export function findMatchingMembers(_query: string, _members: Member[]): Member[] {
  throw todo('findMatchingMembers');
}

/** Cách xưng hô + mô tả vai vế giữa requester và target. */
export function resolveRelation(_requester: Member | null, _target: Member, _allMembers: Member[], _relationships: Relationship[]): MemberWithRelation {
  throw todo('resolveRelation');
}
