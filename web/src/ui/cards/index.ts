/**
 * 8 kiểu Rich Card (Generative UI) của Trợ lý — port của ui/chat/components/RichCardsClan.kt
 * và RichCardsCommunity.kt (Android). Dùng chung props qua './props'.
 */
export { MemorialCardList } from './MemorialCardList';
export { MemberRichCard } from './MemberRichCard';
export { TetRsvpRichCard } from './TetRsvpRichCard';
export { MentorListRichCard } from './MentorListRichCard';
export { SupportListRichCard } from './SupportListRichCard';
export { HistoryStoryRichCard } from './HistoryStoryRichCard';
export { ConfirmWriteRichCard } from './ConfirmWriteRichCard';
export { RichCardRenderer } from './RichCardRenderer';
export type {
  CardProps,
  MemorialListCardProps,
  MemberCardProps,
  TetRsvpCardProps,
  MentorListCardProps,
  SupportListCardProps,
  HistoryStoryCardProps,
  ConfirmWriteCardProps,
  RichCardRendererProps,
} from './props';
