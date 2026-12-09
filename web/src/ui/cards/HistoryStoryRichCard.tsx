/** 6. HISTORY_STORY_CARD — Tri thức công khai Tầng 1 từ ngotoc.vn. BẮT BUỘC ghi nguồn và nút mở bài gốc. */
import type { ReactNode } from 'react';
import { BookOpen, CircleStop, ExternalLink, Volume2 } from 'lucide-react';
import { openUrl } from '../../platform/intents';
import { Badge, Button, Card } from '../prims';
import { CATEGORY_LABEL } from '../../domain/types';
import type { HistoryStoryCardProps } from './props';
import s from './cards.module.css';

export function HistoryStoryRichCard({
  messageId,
  knowledge,
  sourceAttribution,
  isCurrentlySpeaking,
  onTogglePlayAudio,
  style,
}: HistoryStoryCardProps): ReactNode {
  const narration = `${knowledge.title}. ${knowledge.contentChunk}. ${sourceAttribution}`;
  return (
    <Card tone="secondary" style={style} testId={`history_story_card_${knowledge.id}`}>
      <div className={s.row8}>
        <BookOpen size={22} strokeWidth={2} className={s.iconPrimary} aria-hidden />
        <Badge tone="secondary" style={{ fontWeight: 700 }}>{CATEGORY_LABEL[knowledge.category].toUpperCase()}</Badge>
      </div>
      <h3 className={`t-title-large ${s.mt10}`}>{knowledge.title}</h3>
      <p className={`t-body-large ${s.mt8}`}>{knowledge.contentChunk}</p>
      <div className={s.divider} />
      {/* Ghi nguồn bắt buộc theo quy tắc bản quyền ngotoc.vn */}
      <p className={`t-body-small ${s.muted} ${s.italic}`} data-testid="ngotoc_attribution_text">{sourceAttribution}</p>
      <Button
        block
        tone={isCurrentlySpeaking ? 'secondary' : 'primary'}
        icon={isCurrentlySpeaking ? <CircleStop size={20} strokeWidth={2} aria-hidden /> : <Volume2 size={20} strokeWidth={2} aria-hidden />}
        testId={`history_play_audio_${messageId}`}
        style={{ marginTop: 12 }}
        onClick={() => onTogglePlayAudio(narration)}
      >
        {isCurrentlySpeaking ? 'Dừng đọc' : 'Nghe kể chuyện'}
      </Button>
      <Button
        block
        variant="outlined"
        icon={<ExternalLink size={18} strokeWidth={2} aria-hidden />}
        testId={`history_open_source_${knowledge.id}`}
        style={{ marginTop: 8 }}
        onClick={() => openUrl(knowledge.sourceUrl)}
      >
        Đọc bài gốc (ngotoc.vn)
      </Button>
    </Card>
  );
}
