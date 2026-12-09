import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { X } from 'lucide-react';
import { Button, Dialog, FilterChip, IconButton, Segmented, Sheet, Snackbar, SwitchRow, TextField } from './index';

describe('UI primitives', () => {
  it('Button: render, click gọi onClick, disabled thì không', () => {
    const onClick = vi.fn();
    const { getByRole } = render(
      <>
        <Button onClick={onClick}>Lưu thay đổi</Button>
        <Button onClick={onClick} disabled>
          Nút mờ
        </Button>
      </>,
    );
    fireEvent.click(getByRole('button', { name: 'Lưu thay đổi' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    fireEvent.click(getByRole('button', { name: 'Nút mờ' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('IconButton: luôn có aria-label từ prop label', () => {
    const onClick = vi.fn();
    const { getByRole } = render(<IconButton icon={<X size={20} strokeWidth={2} aria-hidden />} label="Đóng bảng" onClick={onClick} />);
    fireEvent.click(getByRole('button', { name: 'Đóng bảng' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('FilterChip: phản chiếu selected qua aria-pressed', () => {
    const { getByRole, rerender } = render(<FilterChip selected onClick={vi.fn()}>Giỗ sắp tới</FilterChip>);
    expect(getByRole('button', { name: 'Giỗ sắp tới' })).toHaveAttribute('aria-pressed', 'true');
    rerender(
      <FilterChip selected={false} onClick={vi.fn()}>
        Giỗ sắp tới
      </FilterChip>,
    );
    expect(getByRole('button', { name: 'Giỗ sắp tới' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('SwitchRow: đang bật → click gọi onChange(false) và aria-checked đúng', () => {
    const onChange = vi.fn();
    const { getByRole } = render(<SwitchRow checked onChange={onChange} title="Cỡ chữ lớn cho người lớn tuổi" />);
    const row = getByRole('switch', { name: 'Cỡ chữ lớn cho người lớn tuổi' });
    expect(row).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(row);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('TextField: có aria-label và gõ chữ gọi onChange', () => {
    const onChange = vi.fn();
    const { getByLabelText } = render(<TextField value="" onChange={onChange} label="Họ và tên" placeholder="VD: Ngô Văn An" />);
    fireEvent.change(getByLabelText('Họ và tên'), { target: { value: 'Ngô Văn Bình' } });
    expect(onChange).toHaveBeenCalledWith('Ngô Văn Bình');
  });

  it('TextField: multiline render textarea và nhận dữ liệu', () => {
    const onChange = vi.fn();
    const { getByLabelText } = render(<TextField value="" onChange={onChange} label="Tiểu sử" multiline rows={3} maxRows={6} />);
    const area = getByLabelText('Tiểu sử');
    expect(area.tagName).toBe('TEXTAREA');
    fireEvent.change(area, { target: { value: 'Cụ tổ sinh năm 1902' } });
    expect(onChange).toHaveBeenCalledWith('Cụ tổ sinh năm 1902');
  });

  it('Sheet: mở ra có role dialog, Escape và bấm lớp phủ đều gọi onClose', () => {
    const onClose = vi.fn();
    const { getByRole, getByTestId } = render(
      <Sheet open onClose={onClose} title="Chọn thành viên" testId="sheet">
        <p>Nội dung thử</p>
      </Sheet>,
    );
    expect(getByRole('dialog', { name: 'Chọn thành viên' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(getByTestId('sheet-scrim'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('Sheet: open=false không render gì', () => {
    const { queryByRole } = render(<Sheet open={false} onClose={vi.fn()}>Ẩn</Sheet>);
    expect(queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Dialog: "Xác nhận" gọi onConfirm, "Hủy" gọi onClose', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    const { getByRole } = render(
      <Dialog open onClose={onClose} onConfirm={onConfirm} title="Xóa thành viên?">
        <p>Thao tác này không thể hoàn tác.</p>
      </Dialog>,
    );
    expect(getByRole('dialog', { name: 'Xóa thành viên?' })).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: 'Xác nhận' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(getByRole('button', { name: 'Hủy' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Segmented: role radiogroup, chọn mục gọi onChange với giá trị mới', () => {
    const onChange = vi.fn();
    const { getByRole } = render(
      <Segmented
        value="chat"
        onChange={onChange}
        ariaLabel="Chế độ xem"
        options={[
          { value: 'chat', label: 'Trò chuyện' },
          { value: 'tree', label: 'Cây gia phả' },
          { value: 'directory', label: 'Danh bạ' },
        ]}
      />,
    );
    expect(getByRole('radiogroup', { name: 'Chế độ xem' })).toBeInTheDocument();
    expect(getByRole('radio', { name: 'Trò chuyện' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(getByRole('radio', { name: 'Cây gia phả' }));
    expect(onChange).toHaveBeenCalledWith('tree');
  });

  it('Snackbar: hiện thông báo và tự gọi onDismiss sau 4 giây', () => {
    vi.useFakeTimers();
    try {
      const onDismiss = vi.fn();
      const { getByText } = render(<Snackbar message="Đã lưu thay đổi" onDismiss={onDismiss} />);
      expect(getByText('Đã lưu thay đổi')).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(onDismiss).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
