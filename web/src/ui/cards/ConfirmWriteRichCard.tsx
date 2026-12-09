/** 7. CONFIRM_WRITE_CARD — Thẻ xác nhận ghi dữ liệu (Human-in-the-Loop). Chỉ ghi khi bấm "Xác nhận lưu". */
import type { ReactNode } from 'react';
import { Check, NotebookPen, X } from 'lucide-react';
import { Button, Card } from '../prims';
import { pendingActionSummaryFields, pendingActionTitle } from '../../domain/types';
import type { ConfirmWriteCardProps } from './props';
import s from './cards.module.css';

export function ConfirmWriteRichCard({ messageId, action, state, resultNote, onConfirm, onCancel, style }: ConfirmWriteCardProps): ReactNode {
  const isPending = state === 'PENDING';
  const isConfirmed = state === 'CONFIRMED';
  return (
    <Card
      tone={isPending ? 'secondary' : isConfirmed ? 'tertiary' : 'default'}
      style={style}
      testId={`confirm_write_card_${messageId}`}
    >
      <div className={s.row8}>
        <NotebookPen size={24} strokeWidth={2} className={s.iconPrimary} aria-hidden />
        <p className={`t-title-medium ${s.bold} ${s.grow}`}>{pendingActionTitle(action)}</p>
      </div>
      <div className={`${s.box} ${s.mt10}`}>
        {pendingActionSummaryFields(action).map(([label, value]) => (
          <div key={label}>
            <p className={`t-label-medium ${s.muted}`}>{label}</p>
            <p className={`t-body-medium ${s.mediumWeight}`}>{value}</p>
          </div>
        ))}
      </div>
      {isPending ? (
        <div className={s.btnRow}>
          <Button
            tone="tertiary"
            icon={<Check size={18} strokeWidth={2} aria-hidden />}
            testId={`confirm_save_button_${messageId}`}
            onClick={onConfirm}
          >
            Xác nhận lưu
          </Button>
          <Button
            variant="outlined"
            icon={<X size={18} strokeWidth={2} aria-hidden />}
            testId={`confirm_cancel_button_${messageId}`}
            onClick={onCancel}
          >
            Hủy
          </Button>
        </div>
      ) : (
        <p className={`t-label-large ${s.noteBox} ${isConfirmed ? s.noteConfirmed : s.noteCancelled}`}>
          {resultNote ?? (isConfirmed ? 'Đã xác nhận lưu.' : 'Đã hủy thao tác.')}
        </p>
      )}
    </Card>
  );
}
