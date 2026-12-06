/** 1. MEMORIAL_CARD — Thẻ Ngày giỗ (Âm + Dương năm nay) & nút Chỉ đường Google Maps. */
import type { ReactNode } from 'react';
import { CalendarDays, MapPin } from 'lucide-react';
import { openGoogleMaps } from '../../platform/intents';
import { Badge, Button, Card, MemberAvatar } from '../prims';
import type { MemorialListCardProps } from './props';
import s from './cards.module.css';

export function MemorialCardList({ memorials, variant = 'list', style }: MemorialListCardProps): ReactNode {
  return (
    <div className={variant === 'grid' ? `${s.list} ${s.grid}` : s.list} style={style} data-testid="memorial_card_list">
      {memorials.map((item) => {
        const info = item.member.memorialInfo;
        const grave = info && info.graveLat !== null && info.graveLng !== null ? { lat: info.graveLat, lng: info.graveLng } : null;
        return (
          <Card key={item.member.id} tone="secondary">
            <div className={s.row}>
              <MemberAvatar member={item.member} size={54} />
              <div className={s.grow}>
                <h3 className="t-title-large">{item.member.fullName}</h3>
                <p className={`t-body-medium ${s.primaryText}`}>{`${item.relationLabel} • Đời thứ ${item.member.generation}`}</p>
              </div>
              <Badge tone="primary">{item.daysRemaining === 0 ? 'Hôm nay' : `Còn ${item.daysRemaining} ngày`}</Badge>
            </div>
            <div className={`${s.box} ${s.mt12}`}>
              <div className={s.row8}>
                <CalendarDays size={18} strokeWidth={2} className={s.iconPrimary} aria-hidden />
                <span className="t-title-small">{`Âm lịch: ${item.lunarDateText}`}</span>
              </div>
              <p className={`t-body-medium ${s.muted} ${s.indent}`}>{`Dương lịch gần nhất: ${item.solarDateText}`}</p>
              {item.member.location.trim() !== '' && (
                <p className={`t-body-small ${s.muted} ${s.indent}`}>{`An nghỉ tại: ${item.member.location}`}</p>
              )}
            </div>
            {info !== null && info.biography.trim() !== '' && (
              <p className={`t-body-medium ${s.muted} ${s.mt10}`}>{info.biography}</p>
            )}
            {grave !== null && (
              <Button
                block
                icon={<MapPin size={20} strokeWidth={2} aria-hidden />}
                testId={`memorial_maps_button_${item.member.id}`}
                style={{ marginTop: 14 }}
                onClick={() => openGoogleMaps(grave.lat, grave.lng, `Phần mộ ${item.member.fullName}`)}
              >
                Chỉ đường Google Maps
              </Button>
            )}
          </Card>
        );
      })}
    </div>
  );
}
