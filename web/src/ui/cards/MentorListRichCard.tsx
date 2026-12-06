/** 4. MENTOR_LIST_CARD — Danh sách Mentor chi họ kèm chuyên môn và nút liên hệ 1 chạm. */
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { MessagesSquare, Phone } from 'lucide-react';
import { dialPhone, openZalo } from '../../platform/intents';
import { Badge, Button, Card } from '../prims';
import type { MentorListCardProps } from './props';
import s from './cards.module.css';

export function MentorListRichCard({ queryTopic, mentors, variant = 'list', style }: MentorListCardProps): ReactNode {
  const header = (
    <div className={`${s.rowBetween}${variant === 'grid' ? ` ${s.mentorGridHeader}` : ''}`}>
      <h3 className={`t-title-large ${s.tertiaryText}`}>Cố vấn (Mentor) Chi họ</h3>
      <Badge tone="tertiary">{queryTopic}</Badge>
    </div>
  );
  const entries = mentors.map((mentor, index) => {
    // Khối mentor dùng chung cả 2 variant; ở grid nó được tô như card con qua .mentorGrid .mentorEntry
    const entry = (
      <div className={variant === 'list' && index === 0 ? `${s.mt12} ${s.mentorEntry}` : s.mentorEntry}>
        <p className="t-title-medium">{`${mentor.fullName} (Đời ${mentor.generation})`}</p>
        {mentor.aliases.length > 0 && (
          <p className={`t-body-small ${s.primaryText}`}>{`Thường gọi: ${mentor.aliases.join(', ')}`}</p>
        )}
        <p className={`t-body-medium ${s.muted}`}>{`${mentor.occupation} • ${mentor.location}`}</p>
        {mentor.mentorTags.length > 0 && (
          <div className={s.wrapRow}>
            {mentor.mentorTags.map((tag) => (
              <Badge key={tag} tone="neutral">{tag}</Badge>
            ))}
          </div>
        )}
        <div className={s.btnRow}>
          <Button
            tone="tertiary"
            icon={<Phone size={18} strokeWidth={2} aria-hidden />}
            testId={`mentor_call_${mentor.id}`}
            onClick={() => dialPhone(mentor.phone)}
          >
            Gọi điện
          </Button>
          <Button
            variant="outlined"
            icon={<MessagesSquare size={18} strokeWidth={2} aria-hidden />}
            testId={`mentor_zalo_${mentor.id}`}
            onClick={() => openZalo(mentor.zaloLink, mentor.phone)}
          >
            Nhắn Zalo
          </Button>
        </div>
      </div>
    );
    return (
      <Fragment key={mentor.id}>
        {variant === 'list' && index > 0 && <div className={s.divider} />}
        {entry}
      </Fragment>
    );
  });
  if (variant === 'grid') {
    return (
      <div className={s.mentorGrid} style={style} data-testid="mentor_list_card">
        {header}
        {entries}
      </div>
    );
  }
  return (
    <Card tone="tertiary" style={style} testId="mentor_list_card">
      {header}
      {entries}
    </Card>
  );
}
