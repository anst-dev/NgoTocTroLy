/**
 * Dữ liệu mẫu khởi tạo 2 tầng tách biệt — port của data/local/ClanSeedData.kt.
 * Tầng 1 (Public RAG): tri thức công khai ngotoc.vn. Tầng 2 (Private DB): chi họ Ngô 5 đời.
 */
import type { Member, NgoTocKnowledge, Relationship, SupportRequest, TetSchedule } from './types';

const todo = (name: string) => new Error(`Chưa triển khai: ${name}`);

export function initialMembers(): Member[] {
  throw todo('initialMembers');
}

export function initialRelationships(): Relationship[] {
  throw todo('initialRelationships');
}

export function initialTetSchedules(): TetSchedule[] {
  throw todo('initialTetSchedules');
}

export function initialSupportRequests(): SupportRequest[] {
  throw todo('initialSupportRequests');
}

export function initialNgoTocKnowledge(): NgoTocKnowledge[] {
  throw todo('initialNgoTocKnowledge');
}
