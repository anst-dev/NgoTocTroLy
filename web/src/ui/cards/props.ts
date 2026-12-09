/**
 * Props của 8 Rich Card — giữ nguyên API trong stub index.tsx cũ.
 * Card luôn nhận callback qua props (không tự gọi controller), đúng như Compose.
 */
import type { CSSProperties } from 'react';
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

/** Bố cục danh sách card: 'list' 1 cột (mặc định) hoặc 'grid' đa cột khi màn hình mở rộng. */
export type CardListVariant = 'list' | 'grid';

/** 1. MEMORIAL_CARD */
export interface MemorialListCardProps extends CardProps {
  memorials: UpcomingMemorial[];
  variant?: CardListVariant;
}

/** 2. MEMBER_CARD */
export interface MemberCardProps extends CardProps {
  data: MemberWithRelation;
}

/** 3. TET_RSVP_CARD */
export interface TetRsvpCardProps extends CardProps {
  schedule: TetSchedule;
  activeMemberId: string | null;
  onRsvpSelected: (status: RsvpStatus) => void;
}

/** 4. MENTOR_LIST_CARD */
export interface MentorListCardProps extends CardProps {
  queryTopic: string;
  mentors: Member[];
  variant?: CardListVariant;
}

/** 5. SUPPORT_CARD */
export interface SupportListCardProps extends CardProps {
  requests: SupportRequest[];
  canManageStatus: boolean;
  onToggleResolved: (requestId: string) => void;
  variant?: CardListVariant;
}

/** 6. HISTORY_STORY_CARD */
export interface HistoryStoryCardProps extends CardProps {
  messageId: string;
  knowledge: NgoTocKnowledge;
  sourceAttribution: string;
  isCurrentlySpeaking: boolean;
  onTogglePlayAudio: (narration: string) => void;
}

/** 7. CONFIRM_WRITE_CARD */
export interface ConfirmWriteCardProps extends CardProps {
  messageId: string;
  action: PendingWriteAction;
  state: ConfirmWriteState;
  resultNote: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Bộ điều phối Generative UI cho toàn bộ 8 ui_type. */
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
