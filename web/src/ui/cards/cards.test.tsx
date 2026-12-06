/**
 * Test 8 Rich Card — mock toàn bộ platform/intents để spy 5 hàm liên kết ngoài.
 * Dữ liệu dựng từ seed (nguồn chân truth của Chi họ) + UpcomingMemorial tự lập.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { dialPhone, openGoogleMaps, openUrl, openZalo, shareToZaloOrChooser } from '../../platform/intents';
import { initialMembers, initialNgoTocKnowledge, initialSupportRequests, initialTetSchedules } from '../../domain/seed';
import { MANDATORY_NGOTOC_ATTRIBUTION } from '../../domain/types';
import type { MemberWithRelation, PendingWriteAction, UpcomingMemorial } from '../../domain/types';
import {
  ConfirmWriteRichCard,
  HistoryStoryRichCard,
  MemorialCardList,
  MemberRichCard,
  MentorListRichCard,
  RichCardRenderer,
  SupportListRichCard,
  TetRsvpRichCard,
} from './index';

vi.mock('../../platform/intents', () => ({
  openGoogleMaps: vi.fn(),
  dialPhone: vi.fn(),
  openZalo: vi.fn(),
  shareToZaloOrChooser: vi.fn(),
  openUrl: vi.fn(),
}));

const members = initialMembers();
const ongNoi = members.find((m) => m.id === 'm_ong_noi')!;
const chuBa = members.find((m) => m.id === 'm_chu_ba')!;
const mentees = members.filter((m) => m.isMentorAvailable);

const memorialItem: UpcomingMemorial = {
  member: ongNoi,
  relationLabel: 'Gọi bằng Ông / Bà nội (Ông Nội)',
  lunarDateText: 'Ngày 15 tháng 7 Âm lịch',
  solarDateText: '12/08/2026',
  daysRemaining: 3,
};

const memberData: MemberWithRelation = {
  member: chuBa,
  suggestedAddressing: 'Chú',
  relationSummary: 'Con của ông nội là chú ruột',
};

const upsertAction: PendingWriteAction = {
  kind: 'UpsertMember',
  existingMemberId: null,
  fullName: 'Ngô Văn Bình',
  aliases: ['Bình'],
  generation: 5,
  phone: '0900123456',
  location: 'Hà Nội',
  occupation: 'Sinh viên',
  isDeceased: false,
  memorialInfo: null,
};

const rendererProps = {
  activeMemberId: null,
  isAdminOrElder: false,
  speakingMessageId: null,
  onTetRsvpSelected: vi.fn(),
  onToggleSupportResolved: vi.fn(),
  onTogglePlayAudio: vi.fn(),
  onConfirmWrite: vi.fn(),
  onCancelWrite: vi.fn(),
};

describe('Rich Cards (Generative UI)', () => {
  it('MemorialCardList: hiện tên + Âm lịch + "Còn 3 ngày"; nút Maps mở đúng tham số', () => {
    render(<MemorialCardList memorials={[memorialItem]} />);
    expect(screen.getByText('Ngô Văn Phúc')).toBeInTheDocument();
    expect(screen.getByText('Âm lịch: Ngày 15 tháng 7 Âm lịch')).toBeInTheDocument();
    expect(screen.getByText('Dương lịch gần nhất: 12/08/2026')).toBeInTheDocument();
    expect(screen.getByText('Gọi bằng Ông / Bà nội (Ông Nội) • Đời thứ 2')).toBeInTheDocument();
    expect(screen.getByText('Còn 3 ngày')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('memorial_maps_button_m_ong_noi'));
    expect(openGoogleMaps).toHaveBeenCalledWith(18.6795, 105.6813, 'Phần mộ Ngô Văn Phúc');
  });

  it('MemorialCardList: daysRemaining = 0 → badge "Hôm nay"', () => {
    render(<MemorialCardList memorials={[{ ...memorialItem, daysRemaining: 0 }]} />);
    expect(screen.getByText('Hôm nay')).toBeInTheDocument();
  });

  it('MemberRichCard: gợi ý xưng hô hiện; Gọi điện → dialPhone, Nhắn Zalo → openZalo', () => {
    render(<MemberRichCard data={memberData} />);
    expect(screen.getByText('Gợi ý xưng hô: Chú')).toBeInTheDocument();
    expect(screen.getByText('Thường gọi: Ông Cuội')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('member_call_button_m_chu_ba'));
    expect(dialPhone).toHaveBeenCalledWith('0912345603');
    fireEvent.click(screen.getByTestId('member_zalo_button_m_chu_ba'));
    expect(openZalo).toHaveBeenCalledWith('https://zalo.me/0912345603', '0912345603');
  });

  it('TetRsvpRichCard: đủ điểm dừng; RSVP JOINED/DECLINED; share Zalo đúng body', () => {
    const onRsvpSelected = vi.fn();
    const schedule = initialTetSchedules()[0]!;
    render(<TetRsvpRichCard schedule={schedule} activeMemberId={null} onRsvpSelected={onRsvpSelected} />);
    expect(screen.getByText('Lộ trình các điểm chúc Tết:')).toBeInTheDocument();
    for (const stop of schedule.stops) expect(screen.getByText(stop)).toBeInTheDocument();
    expect(screen.getByText('Trưởng đoàn: Anh Minh (Ngô Đức Minh)')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tet_join_button_tet_mung1'));
    expect(onRsvpSelected).toHaveBeenCalledWith('JOINED');
    fireEvent.click(screen.getByTestId('tet_busy_button_tet_mung1'));
    expect(onRsvpSelected).toHaveBeenCalledWith('DECLINED');
    fireEvent.click(screen.getByTestId('tet_share_zalo_button_tet_mung1'));
    expect(shareToZaloOrChooser).toHaveBeenCalledTimes(1);
    const body = vi.mocked(shareToZaloOrChooser).mock.calls[0][0];
    expect(body).toContain('🧧');
    expect(body).toContain('✅ Hiện có 4 thành viên tham gia.');
    expect(body).toContain('— Chia sẻ từ Ngô Tộc AI');
  });

  it('TetRsvpRichCard: đã JOINED → nhãn "Đã tham gia", dòng người tham gia có tên + báo bận', () => {
    const schedule = initialTetSchedules()[1]!;
    render(<TetRsvpRichCard schedule={schedule} activeMemberId="m_bac_ca" onRsvpSelected={vi.fn()} />);
    expect(screen.getByText('Đã tham gia')).toBeInTheDocument();
    // getByText so bằng chuỗi đã chuẩn hóa whitespace (\n → space)
    expect(screen.getByText('2 người tham gia • 1 báo bận Bác Cả Hùng, Cô Út Mai')).toBeInTheDocument();
  });

  it('MentorListRichCard: đủ số mentor, badge chủ đề và nút liên hệ từng người', () => {
    render(<MentorListRichCard queryTopic="Xây nhà" mentors={mentees} />);
    expect(screen.getByText('Cố vấn (Mentor) Chi họ')).toBeInTheDocument();
    expect(screen.getByText('Xây nhà')).toBeInTheDocument();
    expect(screen.getByText('Ngô Văn An (Đời 3)')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Gọi điện' })).toHaveLength(mentees.length);
    expect(screen.getAllByRole('button', { name: 'Nhắn Zalo' })).toHaveLength(mentees.length);
    fireEvent.click(screen.getByTestId('mentor_call_m_co_ut'));
    expect(dialPhone).toHaveBeenCalledWith('0988112233');
  });

  it('SupportListRichCard: badge riêng tư theo visibility; toggle chỉ khi canManageStatus', () => {
    const requests = initialSupportRequests();
    const onToggleResolved = vi.fn();
    const { rerender } = render(<SupportListRichCard requests={requests} canManageStatus={false} onToggleResolved={onToggleResolved} />);
    expect(screen.getByText('Chỉ Bô lão / Ban trị sự')).toBeInTheDocument();
    expect(screen.getByText('Toàn chi họ')).toBeInTheDocument();
    expect(screen.getAllByText('Đang cần hỗ trợ')).toHaveLength(2);
    expect(screen.queryByTestId('support_toggle_status_sup_1')).not.toBeInTheDocument();
    rerender(<SupportListRichCard requests={requests} canManageStatus onToggleResolved={onToggleResolved} />);
    fireEvent.click(screen.getByTestId('support_toggle_status_sup_2'));
    expect(onToggleResolved).toHaveBeenCalledWith('sup_2');
  });

  it('HistoryStoryRichCard: dòng ghi nguồn bắt buộc; nghe → narration ghép 3 phần; đang đọc → "Dừng đọc"', () => {
    const knowledge = initialNgoTocKnowledge()[0]!;
    const onTogglePlayAudio = vi.fn();
    const { rerender } = render(
      <HistoryStoryRichCard
        messageId="msg_1"
        knowledge={knowledge}
        sourceAttribution={MANDATORY_NGOTOC_ATTRIBUTION}
        isCurrentlySpeaking={false}
        onTogglePlayAudio={onTogglePlayAudio}
      />,
    );
    expect(screen.getByTestId('ngotoc_attribution_text')).toHaveTextContent('Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)');
    expect(screen.getByText('LỊCH SỬ')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('history_play_audio_msg_1'));
    expect(onTogglePlayAudio).toHaveBeenCalledWith(`${knowledge.title}. ${knowledge.contentChunk}. ${MANDATORY_NGOTOC_ATTRIBUTION}`);
    fireEvent.click(screen.getByTestId('history_open_source_k_lich_su_ngo_quyen'));
    expect(openUrl).toHaveBeenCalledWith('https://ngotoc.vn/lich-su-ho-ngo-viet-nam');
    rerender(
      <HistoryStoryRichCard
        messageId="msg_1"
        knowledge={knowledge}
        sourceAttribution={MANDATORY_NGOTOC_ATTRIBUTION}
        isCurrentlySpeaking
        onTogglePlayAudio={onTogglePlayAudio}
      />,
    );
    expect(screen.getByText('Dừng đọc')).toBeInTheDocument();
    expect(screen.queryByText('Nghe kể chuyện')).not.toBeInTheDocument();
  });

  it('ConfirmWriteRichCard: đúng tiêu đề + các cặp label/value; xác nhận/hủy gọi callback', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmWriteRichCard messageId="msg_w" action={upsertAction} state="PENDING" resultNote={null} onConfirm={onConfirm} onCancel={onCancel} />,
    );
    expect(screen.getByText('Thêm thành viên mới vào gia phả')).toBeInTheDocument();
    expect(screen.getByText('Họ và tên')).toBeInTheDocument();
    expect(screen.getByText('Ngô Văn Bình')).toBeInTheDocument();
    expect(screen.getByText('Đời thứ')).toBeInTheDocument();
    expect(screen.getByText('Đời 5')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm_save_button_msg_w'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('confirm_cancel_button_msg_w'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    rerender(
      <ConfirmWriteRichCard messageId="msg_w" action={upsertAction} state="CONFIRMED" resultNote="Đã thêm Ngô Văn Bình vào gia phả." onConfirm={onConfirm} onCancel={onCancel} />,
    );
    expect(screen.getByText('Đã thêm Ngô Văn Bình vào gia phả.')).toBeInTheDocument();
    expect(screen.queryByTestId('confirm_save_button_msg_w')).not.toBeInTheDocument();
  });

  it('ConfirmWriteRichCard: state CANCELLED không có resultNote → thông báo mặc định "Đã hủy thao tác."', () => {
    render(
      <ConfirmWriteRichCard messageId="msg_x" action={upsertAction} state="CANCELLED" resultNote={null} onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByText('Đã hủy thao tác.')).toBeInTheDocument();
  });

  it('RichCardRenderer: TEXT → không render gì', () => {
    const { container } = render(<RichCardRenderer messageId="m1" payload={{ uiType: 'TEXT' }} {...rendererProps} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('RichCardRenderer: MEMORIAL_CARD → ra MemorialCardList; HISTORY_STORY_CARD → đang đọc khi khớp speakingMessageId', () => {
    const onTogglePlayAudio = vi.fn();
    const knowledge = initialNgoTocKnowledge()[0]!;
    const { rerender } = render(
      <RichCardRenderer
        messageId="m2"
        payload={{ uiType: 'MEMORIAL_CARD', memorials: [memorialItem] }}
        {...rendererProps}
      />,
    );
    expect(screen.getByText('Ngô Văn Phúc')).toBeInTheDocument();
    expect(screen.getByText('Còn 3 ngày')).toBeInTheDocument();
    rerender(
      <RichCardRenderer
        messageId="m2"
        payload={{ uiType: 'HISTORY_STORY_CARD', knowledge, sourceAttribution: MANDATORY_NGOTOC_ATTRIBUTION }}
        {...rendererProps}
        speakingMessageId="m2"
        onTogglePlayAudio={onTogglePlayAudio}
      />,
    );
    expect(screen.getByText('Dừng đọc')).toBeInTheDocument();
  });
});
