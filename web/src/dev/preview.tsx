import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BookOpen, MapPin, Mic, Moon, Phone, Plus, Search, Send, Sparkles, Sun, Type, Users } from 'lucide-react';
import {
  AncestralHallIcon,
  AssistChip,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Fab,
  FilterChip,
  IconButton,
  InfoRow,
  MemberAvatar,
  SectionHeader,
  Segmented,
  Sheet,
  Snackbar,
  SwitchRow,
  TextField,
} from '../ui/prims';
import '../styles/tokens.css';

/* Trang xem trước dev — trưng bày toàn bộ primitive của web/src/ui/prims. */

const css = `
.pv-root { position: relative; z-index: 1; max-width: 760px; margin: 0 auto; padding: 12px 16px calc(56px + var(--safe-bottom)); display: flex; flex-direction: column; gap: 24px; }
.pv-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 8px; }
.pv-section { display: flex; flex-direction: column; gap: 12px; }
.pv-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
`;

const AN: { fullName: string; isDeceased: boolean; avatarUrl: string } = { fullName: 'Ngô Văn An', isDeceased: false, avatarUrl: '' };
const DUC: { fullName: string; isDeceased: boolean; avatarUrl: string } = { fullName: 'Ngô Văn Đức', isDeceased: true, avatarUrl: '' };
const BE: { fullName: string; isDeceased: boolean; avatarUrl: string } = {
  fullName: 'Ngô Thị Bé',
  isDeceased: false,
  avatarUrl:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%23a6731e'/%3E%3Ctext x='16' y='21' font-size='13' text-anchor='middle' fill='%23fff' font-family='sans-serif'%3EB%C3%A9%3C/text%3E%3C/svg%3E",
};

function Preview(): ReactNode {
  const [dark, setDark] = useState(false);
  const [bigToolbar, setBigToolbar] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const [tab, setTab] = useState<'chat' | 'tree' | 'directory'>('tree');
  const [giog, setGiog] = useState(true);
  const [tet, setTet] = useState(false);
  const [bigText, setBigText] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [phone, setPhone] = useState('0912');

  const toggleTheme = () => {
    const next = dark ? 'light' : 'dark';
    setDark(!dark);
    document.documentElement.dataset.theme = next;
  };
  const toggleTextSize = () => {
    const next = bigToolbar ? '1' : '1.18';
    setBigToolbar(!bigToolbar);
    document.documentElement.style.setProperty('--ts', next);
  };

  return (
    <main className="pv-root">
      <style>{css}</style>

      <div className="pv-toolbar">
        <Button variant="outlined" icon={dark ? <Sun size={18} strokeWidth={2} aria-hidden /> : <Moon size={18} strokeWidth={2} aria-hidden />} onClick={toggleTheme}>
          {dark ? 'Giao diện sáng' : 'Giao diện tối'}
        </Button>
        <Button variant="outlined" icon={<Type size={18} strokeWidth={2} aria-hidden />} onClick={toggleTextSize}>
          Chữ lớn
        </Button>
        <Button variant="text" onClick={() => setSheet(true)}>
          Mở Sheet
        </Button>
        <Button variant="text" tone="error" onClick={() => setDialog(true)}>
          Mở Dialog
        </Button>
        <Button variant="text" tone="secondary" onClick={() => setSnack('Đã lưu thay đổi')}>
          Hiện thông báo
        </Button>
      </div>

      <section className="pv-section">
        <SectionHeader title="Nút bấm" subtitle="Filled / outlined / text × 4 tông màu" />
        <div className="pv-row">
          <Button icon={<Send size={18} strokeWidth={2} aria-hidden />}>Gửi lời chúc</Button>
          <Button variant="filled" tone="secondary" icon={<BookOpen size={18} strokeWidth={2} aria-hidden />}>
            Mở đại phả
          </Button>
          <Button variant="filled" tone="tertiary">
            Lưu trữ
          </Button>
          <Button variant="filled" tone="error">
            Xóa hết
          </Button>
          <Button variant="outlined">Nhập liệu</Button>
          <Button variant="text" tone="error">
            Hủy kết nối
          </Button>
          <Button disabled>Vẫy tay</Button>
        </div>
        <Button block icon={<Plus size={18} strokeWidth={2} aria-hidden />}>
          Thêm thành viên mới vào đại phả
        </Button>
      </section>

      <section className="pv-section">
        <SectionHeader title="Thẻ & icon" subtitle="Card tĩnh, Card bấm được, IconButton" />
        <Card>
          <p className="t-body-large">Trưởng tộc: Cụ Ngô Trọng Khánh — thế hệ thứ nhất, khởi lập từ đường năm 1902.</p>
        </Card>
        <Card tone="primary" onClick={() => setSnack('Đã mở chi tiết ngày giỗ')} testId="card-giog">
          <div className="pv-row">
            <strong className="t-title-medium">Giỗ lần thứ 14 của Cụ tổ Ngô Gia</strong>
            <Badge tone="primary">Giỗ sắp tới</Badge>
          </div>
          <p className="t-body-small" style={{ color: 'var(--on-surface-variant)', marginTop: 4 }}>
            Âm lịch 12 tháng 11 — còn 9 ngày nữa.
          </p>
        </Card>
        <Card tone="secondary">
          <p className="t-body-medium">Thẻ tone secondary — viền vàng son pha nhạt.</p>
        </Card>
        <div className="pv-row">
          <IconButton icon={<Mic size={22} strokeWidth={2} aria-hidden />} label="Nhấn để nói" />
          <IconButton icon={<Search size={22} strokeWidth={2} aria-hidden />} label="Tìm thành viên" selected />
          <IconButton icon={<Moon size={22} strokeWidth={2} aria-hidden />} label="Đêm" />
          <IconButton icon={<Send size={22} strokeWidth={2} aria-hidden />} label="Gửi" disabled />
        </div>
      </section>

      <section className="pv-section">
        <SectionHeader title="Chip lọc" subtitle="AssistChip & FilterChip" />
        <div className="pv-row">
          <AssistChip icon={<Plus size={19} strokeWidth={2} aria-hidden />}>Thêm thành viên</AssistChip>
          <FilterChip selected={giog} onClick={() => setGiog(!giog)} icon={<Sparkles size={19} strokeWidth={2} aria-hidden />}>
            Giỗ sắp tới
          </FilterChip>
          <FilterChip selected={tet} onClick={() => setTet(!tet)}>Lịch chúc Tết</FilterChip>
          <FilterChip selected={false} disabled>Danh nhân xa xưa</FilterChip>
        </div>
      </section>

      <section className="pv-section">
        <SectionHeader title="Trường nhập liệu" subtitle="OutlinedTextField — label nổi, icon đầu/cuối, lỗi" />
        <TextField value={name} onChange={setName} label="Họ và tên" placeholder="VD: Ngô Văn An" leadingIcon={<Search size={20} strokeWidth={2} aria-hidden />} />
        <TextField
          value={phone}
          onChange={setPhone}
          label="Số điện thoại"
          inputMode="tel"
          error="Số điện thoại chưa hợp lệ"
          trailingIcon={<Phone size={20} strokeWidth={2} aria-hidden />}
        />
        <TextField value={bio} onChange={setBio} label="Tiểu sử" placeholder="Chép sử ký của cụ..." multiline rows={3} maxRows={6} />
      </section>

      <section className="pv-section">
        <SectionHeader title="Công tắc" subtitle="SwitchRow — cả hàng bấm được" />
        <Card>
          <SwitchRow
            checked={bigText}
            onChange={(next) => {
              setBigText(next);
              document.documentElement.style.setProperty('--ts', next ? '1.18' : '1');
            }}
            icon={<Type size={24} strokeWidth={2} aria-hidden />}
            title="Cỡ chữ lớn cho người lớn tuổi"
            subtitle="Phóng toàn bộ chữ lên 18% cho dễ đọc"
          />
        </Card>
      </section>

      <section className="pv-section">
        <SectionHeader title="Phân đoạn & nút nổi" subtitle="Segmented, Fab có và không nhãn" />
        <Segmented
          value={tab}
          onChange={setTab}
          ariaLabel="Chế độ xem"
          options={[
            { value: 'chat', label: 'Trò chuyện' },
            { value: 'tree', label: 'Cây gia phả' },
            { value: 'directory', label: 'Danh bạ' },
          ]}
        />
        <div className="pv-row">
          <Fab icon={<Plus size={24} strokeWidth={2} aria-hidden />} label="Thêm thành viên" onClick={() => setSheet(true)} />
          <Fab icon={<Mic size={24} strokeWidth={2} aria-hidden />} label="Nhấn để nói" onClick={() => setSnack('Đang nghe...')} />
        </div>
      </section>

      <section className="pv-section">
        <SectionHeader title="Thành viên & nhãn" subtitle="MemberAvatar, Badge" action={<Button variant="text">Xem tất cả</Button>} />
        <div className="pv-row">
          <MemberAvatar member={DUC} />
          <MemberAvatar member={AN} />
          <MemberAvatar member={BE} size={40} />
          <span className="pv-row">
            <AncestralHallIcon size={28} />
            <Users size={28} strokeWidth={2} aria-hidden />
          </span>
        </div>
        <div className="pv-row">
          <Badge tone="primary">Giỗ sắp tới</Badge>
          <Badge>Đệ nhị thế hệ</Badge>
          <Badge tone="tertiary">Bô lão</Badge>
          <Badge tone="neutral">Ở Hà Nội</Badge>
          <Badge tone="error">Đang cần hỗ trợ</Badge>
        </div>
        <div className="pv-row">
          <InfoRow icon={<Phone size={18} strokeWidth={2} aria-hidden />}>0912 345 678 — gọi trực tiếp cho trưởng tộc</InfoRow>
          <InfoRow icon={<MapPin size={18} strokeWidth={2} aria-hidden />}>Từ đường họ Ngô, xóm Nội, xã Đông La</InfoRow>
        </div>
      </section>

      <section className="pv-section">
        <SectionHeader title="Trạng thái rỗng" subtitle="EmptyState" />
        <EmptyState icon={<Sparkles size={24} strokeWidth={2} aria-hidden />}>
          Chưa có lời nhắc giỗ nào trong 30 ngày tới. Thêm ngày giỗ Âm lịch cho từng cụ trong đại phả để được nhắc trước.
        </EmptyState>
      </section>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Thêm thành viên" testId="sheet">
        <div className="pv-section" style={{ gap: 16 }}>
          <TextField value={name} onChange={setName} label="Họ và tên" leadingIcon={<Search size={20} strokeWidth={2} aria-hidden />} />
          <SwitchRow checked={bigText} onChange={setBigText} title="Khai người đã khuất" subtitle="Dùng biểu tượng Từ đường cho avatar" />
          <AssistChip icon={<Plus size={19} strokeWidth={2} aria-hidden />}>Gắn quan hệ với thành viên có sẵn</AssistChip>
          <Button
            block
            onClick={() => {
              setSheet(false);
              setSnack('Đã thêm thành viên vào đại phả');
            }}
          >
            Lưu thành viên
          </Button>
        </div>
      </Sheet>

      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Xóa thành viên khỏi đại phả?"
        confirmText="Xóa"
        onConfirm={() => {
          setDialog(false);
          setSnack('Đã xóa thành viên khỏi đại phả');
        }}
        testId="dialog"
      >
        <p className="t-body-large">Bạn chắc chắn muốn xóa “Ngô Văn An” khỏi đại phả? Mọi quan hệ cha – con gắn với thành viên này cũng sẽ bị gỡ.</p>
        <p className="t-body-small" style={{ color: 'var(--on-surface-variant)' }}>
          Thao tác này không thể hoàn tác.
        </p>
      </Dialog>

      <Snackbar message={snack} onDismiss={() => setSnack(null)} />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);
