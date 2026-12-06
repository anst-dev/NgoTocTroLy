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

export function buildTreeLayout(_members: Member[], _relationships: Relationship[]): FamilyTreeGraphLayout {
  throw new Error('Chưa triển khai: buildTreeLayout');
}
