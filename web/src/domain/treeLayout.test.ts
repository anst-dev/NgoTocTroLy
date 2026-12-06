import { describe, it, expect } from 'vitest';
import { buildTreeLayout, TREE_NODE_SIZE, type TreeNodeLayout } from './treeLayout';
import { initialMembers, initialRelationships } from './seed';

const layout = buildTreeLayout(initialMembers(), initialRelationships());

const node = (id: string): TreeNodeLayout => {
  const found = layout.nodes.find((n) => n.member.id === id);
  if (!found) throw new Error(`Thiếu node ${id} trong layout`);
  return found;
};

describe('treeLayout', () => {
  it('đủ node, band theo đời và các liên kết trên dữ liệu mẫu', () => {
    expect(layout.nodes).toHaveLength(10);
    expect(layout.generationBands).toHaveLength(5);
    expect(layout.spouseLinks).toHaveLength(1);
    expect(layout.parentChildLinks).toHaveLength(8);

    const yOf = (generation: number): number => {
      const band = layout.generationBands.find((b) => b.generation === generation);
      if (!band) throw new Error(`Thiếu band Đời ${generation}`);
      return band.y;
    };
    expect(yOf(1)).toBeLessThan(yOf(2));
    expect(yOf(2)).toBeLessThan(yOf(3));
    expect(yOf(3)).toBeLessThan(yOf(4));
    expect(yOf(4)).toBeLessThan(yOf(5));
  });

  it('hình học khớp tính tay từ hằng số Kotlin (176/108/28/44/76/84/64/36/96)', () => {
    expect(layout.canvasWidth).toBe(764);
    expect(layout.canvasHeight).toBe(976);
    expect(node('m_chu_ba').x).toBe(304);
    expect(node('m_chu_ba').y).toBe(404);
    expect(node('m_bac_ca').x).toBe(524);
    expect(node('m_co_ut').x).toBe(84);
    expect(node('m_ong_noi').x).toBe(202); // 84 + (616 - (176*2+28))/2 : hàng Đời 2 gồm cặp Ông+Bà Nội
    expect(node('m_ong_noi').y).toBe(220);
    layout.nodes.forEach((n) => {
      expect(n.width).toBe(TREE_NODE_SIZE.width);
      expect(n.height).toBe(TREE_NODE_SIZE.height);
    });
  });

  it('liên kết vợ-chồng neo giữa hai node, cha/mẹ → con neo đáy node cha', () => {
    const spouse = layout.spouseLinks[0];
    expect(spouse.leftMemberId).toBe('m_ong_noi');
    expect(spouse.rightMemberId).toBe('m_ba_noi');
    expect(spouse.startX).toBe(node('m_ong_noi').x + TREE_NODE_SIZE.width);
    expect(spouse.endX).toBe(node('m_ba_noi').x);
    expect(spouse.y).toBe(node('m_ong_noi').centerY);

    const childIds = layout.parentChildLinks.map((link) => link.childId);
    expect(childIds).toContain('m_bac_ca');
    expect(childIds).toContain('m_anh_minh');
  });

  it('danh sách rỗng → layout rỗng 400×400', () => {
    const empty = buildTreeLayout([], []);
    expect(empty.nodes).toHaveLength(0);
    expect(empty.spouseLinks).toHaveLength(0);
    expect(empty.parentChildLinks).toHaveLength(0);
    expect(empty.generationBands).toHaveLength(0);
    expect(empty.canvasWidth).toBe(400);
    expect(empty.canvasHeight).toBe(400);
  });
});
