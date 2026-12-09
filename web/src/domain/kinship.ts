/**
 * Chuẩn hóa tiếng Việt, tìm thành viên theo tên/biệt danh và suy luận vai vế xưng hô
 * theo đồ thị quan hệ gia phả — port của domain/util/KinshipResolver.kt.
 */
import type { Member, MemberWithRelation, Relationship } from './types';

/** Unicode NFD → bỏ dấu → 'đ' thành 'd', chữ thường, gộp khoảng trắng. */
export function normalizeVietnamese(input: string): string {
  const decomposed = input.toLowerCase().trim().normalize('NFD');
  return decomposed
    .replace(/[\u0300-\u036f]+/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

const GENERIC_CLAN_TOKENS = new Set([
  'ngo', 'nguyen', 'tran', 'le', 'pham', 'hoang', 'van', 'thi', 'duc', 'quang',
  'ong', 'ba', 'chu', 'co', 'bac', 'anh', 'chi', 'em', 'chau', 'cu', 'be',
]);

/**
 * Tìm kiếm thành viên khớp cả `full_name` và mảng `aliases` (không phân biệt dấu).
 * Tránh khớp nhầm chỉ vì trùng họ "Ngô" hoặc tên đệm phổ biến.
 */
export function findMatchingMembers(query: string, members: Member[]): Member[] {
  const normalizedQuery = normalizeVietnamese(query);
  if (normalizedQuery === '') return [];

  const queryTokens = normalizedQuery.split(' ').filter((token) => token.length >= 2);
  const distinctiveQueryTokens = queryTokens.filter((token) => !GENERIC_CLAN_TOKENS.has(token));

  const scored: { member: Member; score: number }[] = [];
  for (const member of members) {
    const normName = normalizeVietnamese(member.fullName);
    const nameTokens = normName.split(' ').filter((token) => token.length >= 2);
    const givenNameToken = nameTokens.length > 0 ? nameTokens[nameTokens.length - 1] : '';
    const normAliases = member.aliases.map((alias) => normalizeVietnamese(alias));

    let score: number;
    if (normName === normalizedQuery || normAliases.some((alias) => alias === normalizedQuery)) {
      score = 100;
    } else if (
      (normName.includes(normalizedQuery) || normAliases.some((alias) => alias.includes(normalizedQuery)))
      && distinctiveQueryTokens.length > 0
    ) {
      score = 85;
    } else if (normalizedQuery.includes(normName)) {
      score = 80;
    } else if (normAliases.some((alias) => alias.length >= 4 && normalizedQuery.includes(alias))) {
      score = 75;
    } else if (distinctiveQueryTokens.length === 0) {
      score = 0;
    } else {
      const exactGivenMatch = givenNameToken !== '' && distinctiveQueryTokens.some((token) => token === givenNameToken);
      const distinctiveAliasMatches = normAliases.filter((alias) => {
        const aliasWords = alias.split(' ').filter((word) => !GENERIC_CLAN_TOKENS.has(word) && word.length >= 2);
        return aliasWords.length > 0 && aliasWords.some((aw) => distinctiveQueryTokens.some((token) => token === aw));
      }).length;
      const matchedDistinctiveCount = distinctiveQueryTokens.filter(
        (qt) =>
          nameTokens.some((token) => token === qt)
          || normAliases.some((alias) => alias.split(' ').some((word) => word === qt)),
      ).length;
      const ratio = matchedDistinctiveCount / distinctiveQueryTokens.length;
      if (exactGivenMatch && ratio >= 0.5) {
        score = 65 + matchedDistinctiveCount * 10;
      } else if (distinctiveAliasMatches > 0 && ratio >= 0.5) {
        score = 60 + distinctiveAliasMatches * 10;
      } else {
        score = 0;
      }
    }
    if (score > 0) scored.push({ member, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.member);
}

/** Tập cha/mẹ của một thành viên (con → cha/mẹ với FATHER/MOTHER, hoặc CHILD ngược chiều). */
function findParentIds(memberId: string, relationships: Relationship[]): Set<string> {
  const fromDirect = relationships
    .filter((rel) => rel.fromMemberId === memberId && (rel.relationType === 'FATHER' || rel.relationType === 'MOTHER'))
    .map((rel) => rel.toMemberId);
  const fromInverse = relationships
    .filter((rel) => rel.toMemberId === memberId && rel.relationType === 'CHILD')
    .map((rel) => rel.fromMemberId);
  return new Set([...fromDirect, ...fromInverse]);
}

/** Tập con của một thành viên. */
function findChildIds(memberId: string, relationships: Relationship[]): Set<string> {
  const fromDirect = relationships
    .filter((rel) => rel.fromMemberId === memberId && rel.relationType === 'CHILD')
    .map((rel) => rel.toMemberId);
  const fromInverse = relationships
    .filter((rel) => rel.toMemberId === memberId && (rel.relationType === 'FATHER' || rel.relationType === 'MOTHER'))
    .map((rel) => rel.fromMemberId);
  return new Set([...fromDirect, ...fromInverse]);
}

/** Cách xưng hô + mô tả vai vế giữa requester và target dựa trên đồ thị relationships và generation. */
export function resolveRelation(requester: Member | null, target: Member, allMembers: Member[], relationships: Relationship[]): MemberWithRelation {
  if (requester === null) {
    return {
      member: target,
      suggestedAddressing: `Thành viên Đời thứ ${target.generation}`,
      relationSummary: `Chưa xác định người tra cứu — Đời thứ ${target.generation} chi họ Ngô.`,
    };
  }
  if (requester.id === target.id) {
    return {
      member: target,
      suggestedAddressing: 'Chính bạn',
      relationSummary: `Hồ sơ của bạn trong gia phả (Đời thứ ${target.generation}).`,
    };
  }

  // Kiểm tra quan hệ trực tiếp trước
  const directToTarget = relationships.find((rel) => rel.fromMemberId === requester.id && rel.toMemberId === target.id);
  const directFromTarget = relationships.find((rel) => rel.fromMemberId === target.id && rel.toMemberId === requester.id);

  const memberMap = new Map(allMembers.map((m) => [m.id, m]));
  const withGen = ` (Đời ${target.generation}).`;

  if (directToTarget) {
    switch (directToTarget.relationType) {
      case 'FATHER':
        return { member: target, suggestedAddressing: 'Gọi bằng Bố / Cha', relationSummary: `Cha ruột của ${requester.fullName}${withGen}` };
      case 'MOTHER':
        return { member: target, suggestedAddressing: 'Gọi bằng Mẹ', relationSummary: `Mẹ ruột của ${requester.fullName}${withGen}` };
      case 'SPOUSE':
        return { member: target, suggestedAddressing: 'Vợ / Chồng', relationSummary: `Bạn đời của ${requester.fullName}${withGen}` };
      case 'CHILD':
        return { member: target, suggestedAddressing: 'Gọi bằng Con', relationSummary: `Con của ${requester.fullName}${withGen}` };
    }
  }
  if (directFromTarget) {
    switch (directFromTarget.relationType) {
      case 'FATHER':
      case 'MOTHER':
        return { member: target, suggestedAddressing: 'Gọi bằng Con', relationSummary: `Con của ${requester.fullName}${withGen}` };
      case 'SPOUSE':
        return { member: target, suggestedAddressing: 'Vợ / Chồng', relationSummary: `Bạn đời của ${requester.fullName}${withGen}` };
      case 'CHILD':
        return { member: target, suggestedAddressing: 'Gọi bằng Bố / Mẹ', relationSummary: `Bậc sinh thành của ${requester.fullName}${withGen}` };
    }
  }

  // Tìm cha/mẹ của requester để phân biệt nhánh trực hệ (Ông/Bà nội) với nhánh ngang (Bác/Chú/Cô)
  const requesterParents = findParentIds(requester.id, relationships);
  const targetParents = findParentIds(target.id, relationships);

  // Kiểm tra Ông / Bà nội (cha mẹ của cha mẹ)
  const grandparents = new Set([...requesterParents].flatMap((id) => [...findParentIds(id, relationships)]));
  if (grandparents.has(target.id)) {
    const aliasHint = target.aliases.length > 0 ? ` (${target.aliases[0]})` : '';
    return {
      member: target,
      suggestedAddressing: `Gọi bằng Ông / Bà nội${aliasHint}`,
      relationSummary: `Bậc ông bà trực hệ (Đời ${target.generation}) của ${requester.fullName}.`,
    };
  }

  // Kiểm tra Cụ Tổ (cha mẹ của ông bà)
  const greatGrandparents = new Set([...grandparents].flatMap((id) => [...findParentIds(id, relationships)]));
  if (greatGrandparents.has(target.id)) {
    const aliasHint = target.aliases.length > 0 ? ` (${target.aliases[0]})` : '';
    return {
      member: target,
      suggestedAddressing: `Gọi bằng Cụ Tổ${aliasHint}`,
      relationSummary: `Bậc cụ trực hệ (Đời ${target.generation}) — cách ${requester.generation - target.generation} đời.`,
    };
  }

  // Kiểm tra Cháu nội (target là con của con requester)
  const requesterChildren = findChildIds(requester.id, relationships);
  const grandchildren = new Set([...requesterChildren].flatMap((id) => [...findChildIds(id, relationships)]));
  if (grandchildren.has(target.id)) {
    return {
      member: target,
      suggestedAddressing: 'Gọi bằng Cháu nội',
      relationSummary: `Cháu trực hệ (Đời ${target.generation}) của ${requester.fullName}.`,
    };
  }

  // Kiểm tra Anh/Chị/Em ruột (cùng cha hoặc mẹ)
  const shareParent = [...requesterParents].some((id) => targetParents.has(id));
  if (requesterParents.size > 0 && shareParent) {
    const aliasHint = target.aliases.length > 0 ? target.aliases[0] : null;
    return {
      member: target,
      suggestedAddressing: aliasHint !== null ? `Anh/Chị/Em ruột (${aliasHint})` : 'Anh / Chị / Em ruột',
      relationSummary: `Cùng bậc Đời ${target.generation}, chung cha/mẹ với ${requester.fullName}.`,
    };
  }

  // Fallback theo chênh lệch thế hệ (generation diff) + gợi ý alias trong chi họ
  const genDiff = requester.generation - target.generation;
  const primaryAlias = target.aliases.length > 0 ? target.aliases[0] : null;
  const suffix = (label: string) => (primaryAlias !== null ? `${label} (${primaryAlias})` : label);
  let addressing: string;
  let summary: string;
  if (genDiff >= 3) {
    addressing = suffix('Kính gọi Cụ / Kỵ');
    summary = `Bậc tiền bối đời ${target.generation}, trên ${requester.fullName} ${genDiff} đời.`;
  } else if (genDiff === 2) {
    addressing = suffix('Gọi bằng Ông / Bà');
    summary = `Bậc ông bà trong chi họ (Đời ${target.generation}), trên 2 đời.`;
  } else if (genDiff === 1) {
    addressing = primaryAlias !== null ? `Gọi bằng ${primaryAlias}` : 'Gọi bằng Bác / Chú / Cô';
    summary = `Bậc chú bác cô trong chi họ (Đời ${target.generation}), trên 1 đời.`;
  } else if (genDiff === 0) {
    addressing = primaryAlias !== null ? `Xưng hô Anh/Chị/Em (${primaryAlias})` : 'Anh / Chị / Em họ cùng đời';
    summary = `Cùng thế hệ Đời ${target.generation} trong chi họ Ngô.`;
  } else if (genDiff === -1) {
    addressing = suffix('Gọi bằng Cháu');
    summary = `Thế hệ con cháu (Đời ${target.generation}), dưới ${requester.fullName} 1 đời.`;
  } else {
    addressing = 'Gọi bằng Cháu / Chắt';
    summary = `Thế hệ hậu duệ (Đời ${target.generation}), dưới ${requester.fullName} ${-genDiff} đời.`;
  }

  // Thêm thông tin cha/mẹ của target nếu có để tăng độ tin cậy gia phả
  const parentNames = [...targetParents].map((id) => memberMap.get(id)?.fullName).filter((name): name is string => name !== undefined);
  const enrichedSummary = parentNames.length > 0 ? `${summary} Con của ${parentNames.join(' & ')}.` : summary;

  return { member: target, suggestedAddressing: addressing, relationSummary: enrichedSummary };
}
