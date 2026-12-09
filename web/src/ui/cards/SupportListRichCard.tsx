/** 5. SUPPORT_CARD — Thẻ Vòng tròn hỗ trợ kèm badge mức độ riêng tư (ALL_CLAN / CORE_ELDERS_ONLY). */
import type { ReactNode } from 'react';
import { Globe, ListChecks, Lock } from 'lucide-react';
import { Badge, Button, Card } from '../prims';
import { SUPPORT_STATUS_LABEL, VISIBILITY_LABEL } from '../../domain/types';
import type { SupportListCardProps } from './props';
import s from './cards.module.css';

export function SupportListRichCard({
  requests,
  canManageStatus,
  onToggleResolved,
  variant = 'list',
  style,
}: SupportListCardProps): ReactNode {
  return (
    <div
      className={variant === 'grid' ? `${s.list} ${s.grid}` : s.list}
      style={style}
      data-testid="support_card_list"
    >
      {requests.map((item) => {
        const isPrivateElders = item.visibility === 'CORE_ELDERS_ONLY';
        const isResolved = item.status === 'RESOLVED';
        return (
          <Card key={item.id} tone={isPrivateElders ? 'primary' : 'default'}>
            <div className={s.rowBetween}>
              <Badge tone={isPrivateElders ? 'primary' : 'secondary'} style={{ gap: 4 }}>
                {isPrivateElders ? <Lock size={15} strokeWidth={2} aria-hidden /> : <Globe size={15} strokeWidth={2} aria-hidden />}
                {VISIBILITY_LABEL[item.visibility]}
              </Badge>
              <Badge tone={isResolved ? 'tertiary' : 'neutral'}>{SUPPORT_STATUS_LABEL[item.status]}</Badge>
            </div>
            <h3 className={`t-title-large ${s.mt10}`}>{item.title}</h3>
            <p className={`t-body-medium ${s.muted} ${s.mt6}`}>{item.description}</p>
            {item.createdByName.trim() !== '' && (
              <p className={`t-body-small ${s.primaryText} ${s.mt8}`}>{`Người đăng: ${item.createdByName}`}</p>
            )}
            {canManageStatus && (
              <Button
                block
                variant="outlined"
                icon={<ListChecks size={18} strokeWidth={2} aria-hidden />}
                testId={`support_toggle_status_${item.id}`}
                style={{ marginTop: 12 }}
                onClick={() => onToggleResolved(item.id)}
              >
                {isResolved ? 'Mở lại yêu cầu hỗ trợ' : 'Đánh dấu đã hoàn thành'}
              </Button>
            )}
          </Card>
        );
      })}
    </div>
  );
}
