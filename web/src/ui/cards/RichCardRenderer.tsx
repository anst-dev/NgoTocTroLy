/** Bộ điều phối Generative UI cho toàn bộ 8 ui_type. */
import type { ReactNode } from 'react';
import { ConfirmWriteRichCard } from './ConfirmWriteRichCard';
import { HistoryStoryRichCard } from './HistoryStoryRichCard';
import { MentorListRichCard } from './MentorListRichCard';
import { MemberRichCard } from './MemberRichCard';
import { MemorialCardList } from './MemorialCardList';
import { SupportListRichCard } from './SupportListRichCard';
import { TetRsvpRichCard } from './TetRsvpRichCard';
import type { RichCardRendererProps } from './props';

export function RichCardRenderer({
  messageId,
  payload,
  activeMemberId,
  isAdminOrElder,
  speakingMessageId,
  onTetRsvpSelected,
  onToggleSupportResolved,
  onTogglePlayAudio,
  onConfirmWrite,
  onCancelWrite,
  style,
}: RichCardRendererProps): ReactNode {
  switch (payload.uiType) {
    case 'TEXT':
      return null;
    case 'MEMORIAL_CARD':
      return <MemorialCardList memorials={payload.memorials} style={style} />;
    case 'MEMBER_CARD':
      return <MemberRichCard data={payload.memberWithRelation} style={style} />;
    case 'TET_RSVP_CARD':
      return (
        <TetRsvpRichCard
          schedule={payload.schedule}
          activeMemberId={activeMemberId}
          onRsvpSelected={(status) => onTetRsvpSelected(payload.schedule.id, status)}
          style={style}
        />
      );
    case 'MENTOR_LIST_CARD':
      return <MentorListRichCard queryTopic={payload.queryTopic} mentors={payload.mentors} style={style} />;
    case 'SUPPORT_CARD':
      return (
        <SupportListRichCard
          requests={payload.requests}
          canManageStatus={isAdminOrElder}
          onToggleResolved={onToggleSupportResolved}
          style={style}
        />
      );
    case 'HISTORY_STORY_CARD':
      return (
        <HistoryStoryRichCard
          messageId={messageId}
          knowledge={payload.knowledge}
          sourceAttribution={payload.sourceAttribution}
          isCurrentlySpeaking={speakingMessageId === messageId}
          onTogglePlayAudio={onTogglePlayAudio}
          style={style}
        />
      );
    case 'CONFIRM_WRITE_CARD':
      return (
        <ConfirmWriteRichCard
          messageId={messageId}
          action={payload.action}
          state={payload.state}
          resultNote={payload.resultNote}
          onConfirm={onConfirmWrite}
          onCancel={onCancelWrite}
          style={style}
        />
      );
  }
}
