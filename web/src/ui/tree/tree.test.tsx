/**
 * Test Sơ đồ Gia phả — port các kịch bản chính của FamilyTreeScreen:
 * canvas mặc định, danh sách theo đời, tìm kiếm, sheet chi tiết, Gọi điện, dialog thêm thành viên.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { initialMembers, initialRelationships } from '../../domain/seed';
import { buildTreeLayout, TREE_NODE_SIZE } from '../../domain/treeLayout';

vi.mock('../../platform/intents', () => ({
  dialPhone: vi.fn(),
  openZalo: vi.fn(),
  openGoogleMaps: vi.fn(),
  openFacebook: vi.fn(),
  shareToZaloOrChooser: vi.fn(),
}));

import { dialPhone, openFacebook } from '../../platform/intents';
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

  it('Tìm kiếm dùng chung: gõ "Chú Ba" → danh bạ mở ra chỉ còn Ngô Văn An (cây tạm ẩn); "XYZ 999" → báo không khớp', () => {
    renderTree();
    // Mặc định trên điện thoại: cây + thanh Gọi nhanh của danh bạ
    expect(screen.getByTestId('directory_rail')).toBeInTheDocument();
    expect(screen.queryByTestId('directory_contact_m_anh_minh')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('tree_search_input'), { target: { value: 'Chú Ba' } });
    expect(screen.getByTestId('directory_contact_m_chu_ba')).toBeInTheDocument();
    expect(screen.queryByTestId('directory_contact_m_anh_minh')).not.toBeInTheDocument();
    expect(screen.getByTestId('tree_pane').className).toMatch(/treePaneHidden/);

    fireEvent.change(screen.getByTestId('tree_search_input'), { target: { value: 'XYZ 999' } });
    expect(screen.getByText('Không có ai khớp với từ khóa tìm kiếm.')).toBeInTheDocument();
  });

  it('Đang tìm kiếm mà bấm thu gọn → về cây (giữ từ khóa, cây tô nổi kết quả); bấm lại → danh bạ mở lại', () => {
    renderTree();
    fireEvent.change(screen.getByTestId('tree_search_input'), { target: { value: 'Chú Ba' } });
    expect(screen.getByTestId('directory_contact_m_chu_ba')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('directory_toggle_btn'));
    expect(screen.getByTestId('directory_rail')).toBeInTheDocument();
    expect(screen.getByTestId('tree_search_input')).toHaveValue('Chú Ba');
    expect(screen.getByTestId('tree_pane').className).not.toMatch(/treePaneHidden/);
    expect(screen.getByTestId('tree_node_m_chu_ba').className).toMatch(/nodeHighlighted/);

    fireEvent.click(screen.getByTestId('directory_toggle_btn'));
    expect(screen.getByTestId('directory_contact_m_chu_ba')).toBeInTheDocument();
  });

  it('Máy tính / iPad ngang (≥900px): danh bạ mở sẵn cạnh cây, không có nút thu gọn, FAB có chữ', () => {
    // jsdom không có matchMedia thật → giả lập khung rộng ≥900px cho riêng test này
    const original = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes('min-width: 900px'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(() => false),
      })) as unknown as typeof window.matchMedia;
    try {
      renderTree();
      expect(screen.getByTestId('family_tree_canvas_viewport')).toBeInTheDocument();
      expect(screen.getByTestId('directory_contact_m_anh_minh')).toBeInTheDocument();
      expect(screen.queryByTestId('directory_rail')).not.toBeInTheDocument();
      expect(screen.queryByTestId('directory_toggle_btn')).not.toBeInTheDocument();
      expect(screen.getByTestId('tree_pane').className).not.toMatch(/treePaneHidden/);
      expect(screen.getByTestId('tree_add_member_fab')).toHaveTextContent('Thêm thành viên');
    } finally {
      window.matchMedia = original;
    }
  });

  it('Chạm node Ông Nội mở sheet: xưng hô đúng vai vế + Hỏi AI chuyển tab Chat', () => {
    const { controller } = renderTree();
    fireEvent.click(screen.getByTestId('tree_node_m_ong_noi'));
    expect(screen.getByRole('dialog')).toHaveTextContent('Gọi bằng Ông / Bà nội (Ông Nội)');
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi Trợ lý AI về người này' }));
    expect(controller.askAiFromOtherTab).toHaveBeenCalledWith('Tìm Ngô Văn Phúc');
  });

  it('Sửa hồ sơ từ sheet: nạp sẵn dữ liệu, lưu thay đổi với đúng id và không thay đổi quan hệ', () => {
    const { controller } = renderTree();
    fireEvent.click(screen.getByTestId('tree_node_m_anh_minh'));
    fireEvent.click(screen.getByTestId('tree_edit_member_btn'));

    expect(screen.getByRole('dialog')).toHaveTextContent('Sửa hồ sơ: Ngô Đức Minh');
    expect(screen.getByTestId('tree_add_name_input')).toHaveValue('Ngô Đức Minh');
    expect(screen.getByLabelText('Đời thứ')).toHaveValue('4');
    expect(screen.queryByText('Gắn nhánh quan hệ trên sơ đồ:')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('tree_add_name_input'), { target: { value: 'Ngô Đức Minh mới' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(controller.updateMemberDirectly).toHaveBeenCalledWith('m_anh_minh', {
      fullName: 'Ngô Đức Minh mới',
      aliasesText: 'Anh Minh, Minh IT, Minh Trưởng đoàn',
      generation: 4,
      phone: '0904556677',
      location: 'Thanh Xuân, Hà Nội',
      occupation: 'Kỹ sư Phần mềm cao cấp',
      isDeceased: false,
      lunarDay: null,
      lunarMonth: null,
      relatedMemberId: null,
      relationType: null,
    });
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

  it('Thêm nhanh từ thẻ thành viên: bấm "+ Vợ/Chồng" hoặc "+ Cha/Mẹ" tự điền người nối nhánh, tự tính Đời thứ và hỗ trợ Lưu & thêm tiếp', () => {
    const { controller } = renderTree();
    fireEvent.click(screen.getByTestId('tree_node_m_anh_minh'));
    fireEvent.click(screen.getByTestId('tree_sheet_quick_add_spouse'));

    expect(screen.getByTestId('tree_add_preview_banner')).toHaveTextContent('Vợ / Chồng của Ngô Đức Minh • Tự xếp Đời 4');
    fireEvent.change(screen.getByTestId('tree_add_name_input'), { target: { value: 'Lê Thị Hương' } });
    fireEvent.click(screen.getByTestId('tree_add_save_and_next_btn'));

    expect(controller.addMemberDirectly).toHaveBeenCalledWith(
      expect.objectContaining({
        fullName: 'Lê Thị Hương',
        generation: 4,
        relatedMemberId: 'm_anh_minh',
        relationType: 'SPOUSE',
      }),
    );
    expect(screen.getByTestId('tree_add_saved_banner')).toHaveTextContent('Đã lưu Lê Thị Hương!');
    expect(screen.getByTestId('tree_add_name_input')).toHaveValue('');
  });

  it('Thanh Gọi nhanh: nút điện thoại gọi thẳng; bấm ảnh mở hồ sơ và cây tô nổi đúng người', () => {
    renderTree();
    fireEvent.click(screen.getByTestId('directory_rail_call_m_anh_minh'));
    expect(dialPhone).toHaveBeenCalledWith('0904556677');

    fireEvent.click(screen.getByTestId('directory_rail_m_co_ut'));
    expect(screen.getByRole('dialog')).toHaveTextContent('Ngô Thị Mai');
    expect(screen.getByTestId('tree_node_m_co_ut').className).toMatch(/nodeHighlighted/);
    expect(screen.getByTestId('tree_node_m_anh_minh').className).not.toMatch(/nodeHighlighted/);
  });

  it('Điện thoại: bấm tiêu đề mở danh sách đầy đủ (cây nhường chỗ), bấm lần nữa thu gọn về thanh Gọi nhanh', () => {
    renderTree();
    fireEvent.click(screen.getByTestId('directory_toggle_btn'));
    expect(screen.getByTestId('directory_contact_m_anh_minh')).toBeInTheDocument();
    expect(screen.queryByTestId('directory_rail')).not.toBeInTheDocument();
    expect(screen.getByTestId('tree_pane').className).toMatch(/treePaneHidden/);

    fireEvent.click(screen.getByTestId('directory_toggle_btn'));
    expect(screen.getByTestId('directory_rail')).toBeInTheDocument();
    expect(screen.getByTestId('tree_pane').className).not.toMatch(/treePaneHidden/);
  });

  it('Danh bạ: có link Facebook → mở trang cá nhân; chưa có link → nút FB tắt, hồ sơ đề xuất "Tìm trên Facebook"', () => {
    renderTree();
    fireEvent.click(screen.getByTestId('directory_toggle_btn'));
    fireEvent.click(screen.getByTestId('directory_fb_m_anh_minh'));
    expect(openFacebook).toHaveBeenCalledWith('https://www.facebook.com/ngoducminh.it', 'Ngô Đức Minh');
    expect(screen.getByTestId('directory_fb_m_bac_ca')).toBeDisabled();

    fireEvent.click(screen.getByTestId('directory_contact_m_bac_ca'));
    expect(screen.getByRole('dialog')).toHaveTextContent('Tìm trên Facebook');
    fireEvent.click(screen.getByRole('button', { name: 'Tìm trên Facebook' }));
    expect(openFacebook).toHaveBeenLastCalledWith('', 'Ngô Văn Hùng');
  });

  it('Khung cây đổi kích thước (xoay máy, nới cửa sổ) → tự căn giữa lại; đã tự thu phóng thì giữ góc nhìn của người dùng', () => {
    // Giả lập kích thước khung (jsdom luôn trả 0) và bắt callback ResizeObserver
    const size = { width: 390, height: 400 };
    const proto = HTMLElement.prototype;
    const originalWidth = Object.getOwnPropertyDescriptor(proto, 'clientWidth');
    const originalHeight = Object.getOwnPropertyDescriptor(proto, 'clientHeight');
    Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => size.width });
    Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => size.height });
    const resizeCallbacks: Array<() => void> = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resizeCallbacks.push(callback);
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    try {
      renderTree();
      const transform = (): string =>
        (document.querySelector('[data-testid="family_tree_canvas_viewport"] > div') as HTMLElement).style.transform;
      // Lấy x trong "translate(<x>px, …)" để so theo số (tránh sai số dấu phẩy động ở cuối chuỗi)
      const translateX = (): number => Number(/translate\(([-\d.e]+)px/.exec(transform())?.[1]);
      const layout = buildTreeLayout(initialMembers(), initialRelationships());
      const minX = Math.min(...layout.nodes.map((n) => n.x));
      const maxX = Math.max(...layout.nodes.map((n) => n.x + TREE_NODE_SIZE.width));
      // Khung 400px cao không đủ thu vừa cả 5 đời → giữ cỡ mặc định 0.82, chỉ căn giữa ngang
      const centeredX = (viewportWidth: number): number => (viewportWidth - (maxX - minX) * 0.82) / 2 - minX * 0.82;
      expect(transform()).toContain('scale(0.82)');
      expect(translateX()).toBeCloseTo(centeredX(390), 6);

      size.width = 800;
      act(() => resizeCallbacks.forEach((callback) => callback()));
      expect(translateX()).toBeCloseTo(centeredX(800), 6);

      fireEvent.click(screen.getByTestId('tree_zoom_in_btn'));
      const userTransform = transform();
      expect(userTransform).toContain('scale(1)');
      size.width = 1000;
      act(() => resizeCallbacks.forEach((callback) => callback()));
      expect(transform()).toBe(userTransform);
    } finally {
      Reflect.deleteProperty(proto, 'clientWidth');
      Reflect.deleteProperty(proto, 'clientHeight');
      if (originalWidth) Object.defineProperty(proto, 'clientWidth', originalWidth);
      if (originalHeight) Object.defineProperty(proto, 'clientHeight', originalHeight);
    }
  });

  it('Khi members rỗng và backend đã cấu hình nhưng chưa đăng nhập → hiện nút "Đăng nhập ngay" mở ProfileSheet', () => {
    const { controller } = renderTree(undefined, {
      auth: {
        isFirebaseConfigured: true,
        isSignedIn: false,
        uid: null,
        email: null,
        displayName: null,
        role: 'MEMBER',
        isBusy: false,
        errorMessage: null,
      },
    });
    act(() => {
      controller.repo.db.set({ members: [], relationships: [] });
    });

    const loginBtn = screen.getByTestId('tree_empty_login_btn');
    expect(loginBtn).toHaveTextContent('Đăng nhập ngay');
    fireEvent.click(loginBtn);
    expect(controller.setProfileSheetVisible).toHaveBeenCalledWith(true);
  });
});
