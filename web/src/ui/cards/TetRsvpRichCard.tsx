/** 3. TET_RSVP_CARD — Lịch trình đi chúc Tết, điểm dừng, RSVP Tham gia / Bận, Chia sẻ sang Zalo. */
import type { ReactNode } from 'react';
import { CircleCheck, Route, Share2, Users, X } from 'lucide-react';
import { shareToZaloOrChooser } from '../../platform/intents';
import { Button, Card } from '../prims';
import type { TetRsvpCardProps } from './props';
import s from './cards.module.css';

export function TetRsvpRichCard({ schedule, activeMemberId, onRsvpSelected, style }: TetRsvpCardProps): ReactNode {
  const joinedList = schedule.participants.filter((p) => p.status === 'JOINED');
  const declinedList = schedule.participants.filter((p) => p.status === 'DECLINED');
  const myStatus = schedule.participants.find((p) => p.memberId === activeMemberId)?.status;
  const isJoined = myStatus === 'JOINED';
  const isDeclined = myStatus === 'DECLINED';
  const namesPreview = joinedList.map((p) => (p.memberName.trim() === '' ? p.memberId : p.memberName)).join(', ');
  const shareBody = [
    `🧧 ${schedule.title}`,
    `⏰ ${schedule.startTimeIso}`,
    `👤 Trưởng đoàn: ${schedule.leaderName}`,
    `📍 Lộ trình: ${schedule.stops.join(' → ')}`,
    `✅ Hiện có ${joinedList.length} thành viên tham gia.`,
    '— Chia sẻ từ Ngô Tộc AI',
  ].join('\n');

  return (
    <Card tone="primary" style={style} testId={`tet_rsvp_card_${schedule.id}`}>
      <div className={s.row}>
        <span className={s.routeCircle}>
          <Route size={24} strokeWidth={2} aria-hidden />
        </span>
        <div className={s.grow}>
          <h3 className={`t-title-large ${s.titlePrimary}`}>{schedule.title}</h3>
          <p className={`t-body-medium ${s.muted}`}>{schedule.startTimeIso}</p>
        </div>
      </div>
      <p className={`t-title-small ${s.mt12}`}>{`Trưởng đoàn: ${schedule.leaderName}`}</p>
      <div className={`${s.box} ${s.mt10}`}>
        <span className={`t-label-large ${s.muted}`}>Lộ trình các điểm chúc Tết:</span>
        {schedule.stops.map((stop, idx) => (
          <div key={`${idx}_${stop}`} className={s.row8}>
            <span className={s.stopDot}>
              <span className="t-label-small" style={{ fontWeight: 700 }}>{`${idx + 1}`}</span>
            </span>
            <span className="t-body-medium">{stop}</span>
          </div>
        ))}
      </div>
      <div className={`${s.row8} ${s.mt10}`}>
        <Users size={20} strokeWidth={2} className={s.iconTertiary} aria-hidden />
        <span className={`t-body-small ${s.muted} ${s.preLine}`}>
          {`${joinedList.length} người tham gia${declinedList.length > 0 ? ` • ${declinedList.length} báo bận` : ''}${namesPreview !== '' ? `\n${namesPreview}` : ''}`}
        </span>
      </div>
      <div className={s.btnRow}>
        <Button
          tone={isJoined ? 'tertiary' : 'primary'}
          icon={<CircleCheck size={18} strokeWidth={2} aria-hidden />}
          testId={`tet_join_button_${schedule.id}`}
          onClick={() => onRsvpSelected('JOINED')}
        >
          {isJoined ? 'Đã tham gia' : 'Tham gia'}
        </Button>
        <Button
          variant="outlined"
          tone={isDeclined ? 'error' : 'primary'}
          style={isDeclined ? { background: 'var(--error-container)' } : undefined}
          icon={<X size={18} strokeWidth={2} aria-hidden />}
          testId={`tet_busy_button_${schedule.id}`}
          onClick={() => onRsvpSelected('DECLINED')}
        >
          {isDeclined ? 'Đã báo bận' : 'Bận'}
        </Button>
      </div>
      <Button
        block
        variant="outlined"
        icon={<Share2 size={18} strokeWidth={2} aria-hidden />}
        testId={`tet_share_zalo_button_${schedule.id}`}
        style={{ marginTop: 8 }}
        onClick={() => shareToZaloOrChooser(shareBody)}
      >
        Chia sẻ sang Zalo
      </Button>
    </Card>
  );
}
