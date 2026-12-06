/** 4. MENTOR_LIST_CARD — Danh sách Mentor chi họ kèm chuyên môn và nút liên hệ 1 chạm. */
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { MessagesSquare, Phone } from 'lucide-react';
import { dialPhone, openZalo } from '../../platform/intents';
import { Badge, Button, Card } from '../prims';
import type { MentorListCardProps } from './props';
import s from './cards.module.css';

export function MentorListRichCard({ queryTopic, mentors, style }: MentorListCardProps): ReactNode {
  return (
    <Card tone="tertiary" style={style} testId="mentor_list_card">
      <div className={s.rowBetween}>
        <h3 className={`t-title-large ${s.tertiaryText}`}>Cố vấn (Mentor) Chi họ</h3>
        <Badge tone="tertiary">{queryTopic}</Badge>
      </div>
      {mentors.map((mentor, index) => (
        <Fragment key={mentor.id}>
          {index > 0 && <div className={s.divider} />}
          <div className={index > 0 ? undefined : s.mt12}>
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
        </Fragment>
      ))}
    </Card>
  );
}
