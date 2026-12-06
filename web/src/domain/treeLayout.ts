/**
 * Bộ tính tọa độ Sơ đồ Gia phả theo từng đời — port của ui/tree/FamilyTreeLayout.kt.
 * Đơn vị tọa độ = dp của Android = px CSS.
 */
import type { Member, Relationship } from './types';

export interface TreeNodeLayout {
  member: Member;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Giá trị suy ra: tâm X, tâm Y, mép trên, mép dưới. */
  centerX: number;
  centerY: number;
  top: number;
  bottom: number;
}

export interface SpouseLink {
  leftMemberId: string;
  rightMemberId: string;
  startX: number;
  endX: number;
  y: number;
}

export interface ParentChildLink {
  childId: string;
  parentAnchorX: number;
  parentAnchorY: number;
  childTopX: number;
  childTopY: number;
}

export interface GenerationBand {
  generation: number;
  y: number;
  memberCount: number;
}

export interface FamilyTreeGraphLayout {
  nodes: TreeNodeLayout[];
  spouseLinks: SpouseLink[];
  parentChildLinks: ParentChildLink[];
  generationBands: GenerationBand[];
  canvasWidth: number;
  canvasHeight: number;
}

/** Kích thước thẻ thành viên (NODE_WIDTH_DP = 176, NODE_HEIGHT_DP = 108). */
export const TREE_NODE_SIZE = { width: 176, height: 108 } as const;

const NODE_WIDTH_DP = 176;
const NODE_HEIGHT_DP = 108;
const SPOUSE_GAP_DP = 28;
const SIBLING_GAP_DP = 44;
const ROW_VERTICAL_GAP_DP = 76;
const LEFT_GUTTER_DP = 84;
const RIGHT_PADDING_DP = 64;
const TOP_PADDING_DP = 36;
const BOTTOM_PADDING_DP = 96;

interface RowUnits {
  generation: number;
  units: Member[][];
  totalWidth: number;
}

/** Bộ tính toán tọa độ theo từng đời (Generation-tiered layout): cặp vợ chồng cạnh nhau, con cháu gần trục cha/mẹ. */
export function buildTreeLayout(members: Member[], relationships: Relationship[]): FamilyTreeGraphLayout {
  if (members.length === 0) {
    return { nodes: [], spouseLinks: [], parentChildLinks: [], generationBands: [], canvasWidth: 400, canvasHeight: 400 };
  }

  const memberMap = new Map(members.map((m) => [m.id, m]));

  // Bản đồ vợ/chồng 2 chiều
  const spouseMap = new Map<string, string>();
  relationships.forEach((rel) => {
    if (rel.relationType === 'SPOUSE' && memberMap.has(rel.fromMemberId) && memberMap.has(rel.toMemberId)) {
      if (!spouseMap.has(rel.fromMemberId)) spouseMap.set(rel.fromMemberId, rel.toMemberId);
      if (!spouseMap.has(rel.toMemberId)) spouseMap.set(rel.toMemberId, rel.fromMemberId);
    }
  });

  // Bản đồ con -> danh sách cha/mẹ
  const parentsOf = new Map<string, string[]>();
  const addParent = (childId: string, parentId: string) => {
    const list = parentsOf.get(childId);
    if (list) list.push(parentId);
    else parentsOf.set(childId, [parentId]);
  };
  relationships.forEach((rel) => {
    if (!memberMap.has(rel.fromMemberId) || !memberMap.has(rel.toMemberId)) return;
    if (rel.relationType === 'FATHER' || rel.relationType === 'MOTHER') addParent(rel.fromMemberId, rel.toMemberId);
    else if (rel.relationType === 'CHILD') addParent(rel.toMemberId, rel.fromMemberId);
  });

  const generations = [...new Set(members.map((m) => m.generation))].sort((a, b) => a - b);
  const nodeById = new Map<string, TreeNodeLayout>();
  const generationBands: GenerationBand[] = [];
  const rows: RowUnits[] = [];
  const tempCenterX = new Map<string, number>();

  generations.forEach((gen) => {
    const genMembers = members.filter((m) => m.generation === gen);
    const visited = new Set<string>();
    const units: Member[][] = [];

    // Sắp xếp thành viên theo trung bình tọa độ X của cha/mẹ ở đời trên để nhánh thẳng hàng
    const parentAvgX = (member: Member): number => {
      const parentXs = (parentsOf.get(member.id) ?? [])
        .map((parentId) => tempCenterX.get(parentId))
        .filter((value): value is number => value !== undefined);
      return parentXs.length > 0 ? parentXs.reduce((sum, value) => sum + value, 0) / parentXs.length : Number.MAX_VALUE;
    };
    const orderedGenMembers = [...genMembers].sort((m1, m2) => {
      const key1 = parentAvgX(m1);
      const key2 = parentAvgX(m2);
      if (key1 !== key2) return key1 - key2;
      if (m1.fullName < m2.fullName) return -1;
      if (m1.fullName > m2.fullName) return 1;
      return 0;
    });

    orderedGenMembers.forEach((member) => {
      if (visited.has(member.id)) return;
      visited.add(member.id);
      const spouseId = spouseMap.get(member.id);
      const spouse = spouseId !== undefined ? memberMap.get(spouseId) : undefined;
      if (spouse && spouse.generation === gen && !visited.has(spouse.id)) {
        visited.add(spouse.id);
        units.push([member, spouse]);
      } else {
        units.push([member]);
      }
    });

    let widthAcc = 0;
    units.forEach((unit, idx) => {
      if (idx > 0) widthAcc += SIBLING_GAP_DP;
      const unitWidth = unit.length === 2 ? NODE_WIDTH_DP * 2 + SPOUSE_GAP_DP : NODE_WIDTH_DP;
      // Ghi nhớ tọa độ tương đối tạm thời cho đời dưới tham chiếu
      unit.forEach((m, uIdx) => {
        tempCenterX.set(m.id, widthAcc + uIdx * (NODE_WIDTH_DP + SPOUSE_GAP_DP) + NODE_WIDTH_DP / 2);
      });
      widthAcc += unitWidth;
    });
    rows.push({ generation: gen, units, totalWidth: widthAcc });
  });

  const maxRowWidth = rows.length > 0 ? Math.max(...rows.map((row) => row.totalWidth)) : NODE_WIDTH_DP;
  const canvasWidth = Math.max(620, LEFT_GUTTER_DP + maxRowWidth + RIGHT_PADDING_DP);

  rows.forEach((row, rowIdx) => {
    const y = TOP_PADDING_DP + rowIdx * (NODE_HEIGHT_DP + ROW_VERTICAL_GAP_DP);
    const usableWidth = canvasWidth - LEFT_GUTTER_DP - RIGHT_PADDING_DP;
    let cursorX = LEFT_GUTTER_DP + Math.max(0, (usableWidth - row.totalWidth) / 2);

    let rowMemberCount = 0;
    row.units.forEach((unit, uIdx) => {
      if (uIdx > 0) cursorX += SIBLING_GAP_DP;
      unit.forEach((member, mIdx) => {
        if (mIdx > 0) cursorX += SPOUSE_GAP_DP;
        const x = cursorX;
        nodeById.set(member.id, {
          member,
          x,
          y,
          width: NODE_WIDTH_DP,
          height: NODE_HEIGHT_DP,
          centerX: x + NODE_WIDTH_DP / 2,
          centerY: y + NODE_HEIGHT_DP / 2,
          top: y,
          bottom: y + NODE_HEIGHT_DP,
        });
        cursorX += NODE_WIDTH_DP;
        rowMemberCount++;
      });
    });
    generationBands.push({ generation: row.generation, y, memberCount: rowMemberCount });
  });

  const canvasHeight = Math.max(
    520,
    TOP_PADDING_DP + rows.length * NODE_HEIGHT_DP + Math.max(rows.length - 1, 0) * ROW_VERTICAL_GAP_DP + BOTTOM_PADDING_DP,
  );

  // Dựng đường nối vợ - chồng
  const spouseLinks: SpouseLink[] = [];
  const seenPairs = new Set<string>();
  relationships.forEach((rel) => {
    if (rel.relationType !== 'SPOUSE') return;
    const a = nodeById.get(rel.fromMemberId);
    const b = nodeById.get(rel.toMemberId);
    if (!a || !b) return;
    const pairKey = [a.member.id, b.member.id].sort().join('|');
    if (!seenPairs.has(pairKey)) {
      seenPairs.add(pairKey);
      const [left, right] = a.x <= b.x ? [a, b] : [b, a];
      spouseLinks.push({
        leftMemberId: left.member.id,
        rightMemberId: right.member.id,
        startX: left.x + left.width,
        endX: right.x,
        y: left.centerY,
      });
    }
  });

  // Dựng đường nối cha/mẹ -> con (ưu tiên điểm neo giữa cặp vợ chồng nếu có cả cha lẫn mẹ)
  const parentChildLinks: ParentChildLink[] = [];
  parentsOf.forEach((parentIds, childId) => {
    const childNode = nodeById.get(childId);
    if (!childNode) return;
    const parentNodes = [...new Set(parentIds)]
      .map((parentId) => nodeById.get(parentId))
      .filter((node): node is TreeNodeLayout => node !== undefined);
    if (parentNodes.length === 0) return;

    let anchorX: number;
    let anchorY: number;
    if (parentNodes.length >= 2) {
      const first = parentNodes[0];
      const second = parentNodes[1];
      const midX = (first.centerX + second.centerX) / 2;
      const maxBottom = Math.max(first.bottom, second.bottom);
      anchorX = midX;
      anchorY = (first.centerY + maxBottom) / 2;
    } else {
      const single = parentNodes[0];
      anchorX = single.centerX;
      anchorY = single.bottom;
    }

    parentChildLinks.push({
      childId,
      parentAnchorX: anchorX,
      parentAnchorY: anchorY,
      childTopX: childNode.centerX,
      childTopY: childNode.top,
    });
  });

  return {
    nodes: [...nodeById.values()],
    spouseLinks,
    parentChildLinks,
    generationBands,
    canvasWidth,
    canvasHeight,
  };
}
