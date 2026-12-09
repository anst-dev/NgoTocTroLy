/** 2. MEMBER_CARD — Thẻ Thành viên kèm biệt danh, đời thứ, cách xưng hô gợi ý, Gọi điện & Nhắn Zalo. */
import type { ReactNode } from 'react';
import { Briefcase, MapPin, MessagesSquare, Phone } from 'lucide-react';
import { dialPhone, openGoogleMaps, openZalo } from '../../platform/intents';
import { Badge, Button, Card, InfoRow, MemberAvatar } from '../prims';
import type { MemberCardProps } from './props';
import s from './cards.module.css';

export function MemberRichCard({ data, style }: MemberCardProps): ReactNode {
  const member = data.member;
  const info = member.memorialInfo;
  const grave = info && info.graveLat !== null && info.graveLng !== null ? { lat: info.graveLat, lng: info.graveLng } : null;
  const showContact = !member.isDeceased && (member.phone.trim() !== '' || member.zaloLink.trim() !== '');
  return (
    <Card style={style} testId={`member_card_${member.id}`}>
      <div className={s.row}>
        <MemberAvatar member={member} size={54} />
        <div className={s.grow}>
          <h3 className="t-title-large">{member.fullName}</h3>
          <p className={`t-body-medium ${s.muted}`}>{`Đời thứ ${member.generation}${member.isDeceased ? ' • Đã khuất' : ''}`}</p>
        </div>
      </div>
      <div className={`${s.boxSecondary} ${s.mt10}`}>
        <p className="t-title-small">{`Gợi ý xưng hô: ${data.suggestedAddressing}`}</p>
        <p className="t-body-small" style={{ opacity: 0.85 }}>{data.relationSummary}</p>
      </div>
      {member.aliases.length > 0 && (
        <div className={s.wrapRow}>
          {member.aliases.map((alias) => (
            <Badge key={alias} tone="neutral">{`Thường gọi: ${alias}`}</Badge>
          ))}
        </div>
      )}
      {member.occupation.trim() !== '' && (
        <div className={s.mt10}>
          <InfoRow icon={<Briefcase size={18} strokeWidth={2} aria-hidden />}>{member.occupation}</InfoRow>
        </div>
      )}
      {member.location.trim() !== '' && (
        <div className={`${member.occupation.trim() !== '' ? s.mt6 : s.mt10}`}>
          <InfoRow icon={<MapPin size={18} strokeWidth={2} className={s.iconMuted} aria-hidden />}>
            <span className={s.muted}>{member.location}</span>
          </InfoRow>
        </div>
      )}
      {showContact && (
        <div className={s.btnRow}>
          <Button
            icon={<Phone size={18} strokeWidth={2} aria-hidden />}
            testId={`member_call_button_${member.id}`}
            onClick={() => dialPhone(member.phone)}
          >
            Gọi điện
          </Button>
          <Button
            variant="outlined"
            icon={<MessagesSquare size={18} strokeWidth={2} aria-hidden />}
            testId={`member_zalo_button_${member.id}`}
            onClick={() => openZalo(member.zaloLink, member.phone)}
          >
            Nhắn Zalo
          </Button>
        </div>
      )}
      {member.isDeceased && grave !== null && (
        <Button
          block
          icon={<MapPin size={18} strokeWidth={2} aria-hidden />}
          style={{ marginTop: 14 }}
          onClick={() => openGoogleMaps(grave.lat, grave.lng, `Phần mộ ${member.fullName}`)}
        >
          Chỉ đường Google Maps
        </Button>
      )}
    </Card>
  );
}
