/**
 * Test Sơ đồ Gia phả — port các kịch bản chính của FamilyTreeScreen:
 * canvas mặc định, danh sách theo đời, tìm kiếm, sheet chi tiết, Gọi điện, dialog thêm thành viên.
 */
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../platform/intents', () => ({
  dialPhone: vi.fn(),
  openZalo: vi.fn(),
  openGoogleMaps: vi.fn(),
}));

import { dialPhone } from '../../platform/intents';
import { renderTree } from './testUtils';

describe('Sơ đồ Gia phả (TreeScreen)', () => {
  it('Render mặc định chế độ Sơ đồ: có viewport canvas và node thành viên', () => {
    renderTree();
    expect(screen.getByTestId('family_tree_canvas_viewport')).toBeInTheDocument();
    const node = screen.getByTestId('tree_node_m_anh_minh');
    expect(node).toHaveTextContent('Ngô Đức Minh');
  });

  it('Chuyển "Theo từng đời" nhóm thành viên theo generation', () => {
    renderTree();
    fireEvent.click(screen.getByRole('radio', { name: 'Theo từng đời' }));
    expect(screen.getByText('Đời thứ 1 (1 thành viên)')).toBeInTheDocument();
    expect(screen.getByText('Đời thứ 5 (2 thành viên)')).toBeInTheDocument();
    expect(screen.getByTestId('gen_list_item_m_chau_nam')).toBeInTheDocument();
  });

  it('Tìm kiếm hiện chip kết quả khớp hoặc thông báo không tìm thấy', () => {
    renderTree();
    const input = screen.getByTestId('tree_search_input');
    fireEvent.change(input, { target: { value: 'Chú Ba' } });
    expect(screen.getByText('Ngô Văn An (Đời 3)')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'XYZ 999' } });
    expect(screen.getByText('Không tìm thấy thành viên khớp "XYZ 999".')).toBeInTheDocument();
  });

  it('Chạm node Ông Nội mở sheet: xưng hô đúng vai vế + Hỏi AI chuyển tab Chat', () => {
    const { controller } = renderTree();
    fireEvent.click(screen.getByTestId('tree_node_m_ong_noi'));
    expect(screen.getByRole('dialog')).toHaveTextContent('Gọi bằng Ông / Bà nội (Ông Nội)');
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi Trợ lý AI về người này' }));
    expect(controller.askAiFromOtherTab).toHaveBeenCalledWith('Tìm Ngô Văn Phúc');
  });

  it('Thành viên còn sống có SĐT: bấm "Gọi điện" mở trình quay số', () => {
    renderTree();
    fireEvent.click(screen.getByTestId('tree_node_m_anh_minh'));
    fireEvent.click(screen.getByRole('button', { name: 'Gọi điện' }));
    expect(dialPhone).toHaveBeenCalledWith('0904556677');
  });

  it('FAB mở dialog thêm thành viên và lưu đúng AddMemberInput', () => {
    const { controller } = renderTree();
    fireEvent.click(screen.getByTestId('tree_add_member_fab'));
    expect(screen.getByRole('dialog')).toHaveTextContent('Thêm thành viên vào Sơ đồ cây');
    fireEvent.change(screen.getByTestId('tree_add_name_input'), { target: { value: 'Ngô Minh Khang' } });
    fireEvent.click(screen.getByRole('button', { name: 'Con của Cha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ngô Đức Minh (Đ4)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu vào gia phả' }));
    expect(controller.addMemberDirectly).toHaveBeenCalledWith({
      fullName: 'Ngô Minh Khang',
      aliasesText: '',
      generation: 5,
      phone: '',
      location: 'Nghệ An',
      occupation: '',
      isDeceased: false,
      lunarDay: null,
      lunarMonth: null,
      relatedMemberId: 'm_anh_minh',
      relationType: 'FATHER',
    });
  });

  it('Dialog thêm: tên dưới 2 ký tự thì nút Lưu bị vô hiệu', () => {
    renderTree();
    fireEvent.click(screen.getByTestId('tree_add_member_fab'));
    fireEvent.change(screen.getByTestId('tree_add_name_input'), { target: { value: 'A' } });
    expect(screen.getByRole('button', { name: 'Lưu vào gia phả' })).toBeDisabled();
  });
});
