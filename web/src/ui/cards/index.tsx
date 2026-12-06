/**
 * 8 kiểu Rich Card (Generative UI) của Trợ lý — port của ui/chat/components/RichCardsClan.kt và RichCardsCommunity.kt.
 * Card luôn nhận callback qua props (không tự gọi controller), đúng như Compose.
 */
import type { CSSProperties, ReactNode } from 'react';
import type {
  ConfirmWriteState,
  Member,
  MemberWithRelation,
  NgoTocKnowledge,
  PendingWriteAction,
  RichCardPayload,
  RsvpStatus,
  SupportRequest,
  TetSchedule,
  UpcomingMemorial,
} from '../../domain/types';

export interface CardProps {
  style?: CSSProperties;
}

export interface TetRsvpCardProps extends CardProps {
  schedule: TetSchedule;
  activeMemberId: string | null;
  onRsvpSelected: (status: RsvpStatus) => void;
}

export interface HistoryStoryCardProps extends CardProps {
  messageId: string;
  knowledge: NgoTocKnowledge;
  sourceAttribution: string;
  isCurrentlySpeaking: boolean;
  onTogglePlayAudio: (narration: string) => void;
}

export interface ConfirmWriteCardProps extends CardProps {
  messageId: string;
  action: PendingWriteAction;
  state: ConfirmWriteState;
  resultNote: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export interface RichCardRendererProps extends CardProps {
  messageId: string;
  payload: RichCardPayload;
  activeMemberId: string | null;
  isAdminOrElder: boolean;
  speakingMessageId: string | null;
  onTetRsvpSelected: (scheduleId: string, status: RsvpStatus) => void;
  onToggleSupportResolved: (requestId: string) => void;
  onTogglePlayAudio: (textToRead: string) => void;
  onConfirmWrite: () => void;
  onCancelWrite: () => void;
}

const todo = (name: string) => new Error(`Chưa triển khai: ${name}`);

/** 1. MEMORIAL_CARD — ngày giỗ (Âm + Dương năm nay) & nút Chỉ đường Google Maps. */
export function MemorialCardList(_props: CardProps & { memorials: UpcomingMemorial[] }): ReactNode {
  throw todo('MemorialCardList');
}

/** 2. MEMBER_CARD — thành viên kèm biệt danh, đời, cách xưng hô, Gọi điện & Nhắn Zalo. */
export function MemberRichCard(_props: CardProps & { data: MemberWithRelation }): ReactNode {
  throw todo('MemberRichCard');
}

/** 3. TET_RSVP_CARD — lịch chúc Tết, lộ trình, Tham gia / Bận, Chia sẻ sang Zalo. */
export function TetRsvpRichCard(_props: TetRsvpCardProps): ReactNode {
  throw todo('TetRsvpRichCard');
}

/** 4. MENTOR_LIST_CARD — danh sách Mentor kèm chuyên môn và nút liên hệ 1 chạm. */
export function MentorListRichCard(_props: CardProps & { queryTopic: string; mentors: Member[] }): ReactNode {
  throw todo('MentorListRichCard');
}

/** 5. SUPPORT_CARD — Vòng tròn hỗ trợ, badge riêng tư & trạng thái. */
export function SupportListRichCard(
  _props: CardProps & { requests: SupportRequest[]; canManageStatus: boolean; onToggleResolved: (requestId: string) => void },
): ReactNode {
  throw todo('SupportListRichCard');
}

/** 6. HISTORY_STORY_CARD — tri thức công khai Tầng 1, bắt buộc ghi nguồn ngotoc.vn. */
export function HistoryStoryRichCard(_props: HistoryStoryCardProps): ReactNode {
  throw todo('HistoryStoryRichCard');
}

/** 7. CONFIRM_WRITE_CARD — xác nhận ghi dữ liệu (Human-in-the-Loop). */
export function ConfirmWriteRichCard(_props: ConfirmWriteCardProps): ReactNode {
  throw todo('ConfirmWriteRichCard');
}

/** Bộ điều phối Generative UI cho toàn bộ 8 ui_type. */
export function RichCardRenderer(_props: RichCardRendererProps): ReactNode {
  throw todo('RichCardRenderer');
}
