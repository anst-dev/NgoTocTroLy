import { useRef } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';
import { useModalA11y } from './useModalA11y';
import s from './Sheet.module.css';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: ReactNode;
  testId?: string;
}

/** ModalBottomSheet M3 — trượt từ đáy, kéo thanh kéo xuống >80px để đóng. */
export function Sheet({ open, onClose, children, title, testId }: SheetProps): ReactNode {
  const panelRef = useRef<HTMLDivElement>(null);
  const dragY = useRef<number | null>(null);
  useModalA11y(open, onClose, panelRef);
  if (!open) return null;
  const startDrag = (e: PointerEvent<HTMLDivElement>) => {
    dragY.current = e.clientY;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const moveDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (dragY.current !== null && e.clientY - dragY.current > 80) {
      dragY.current = null;
      onClose();
    }
  };
  return (
    <div className={s.overlay} data-testid={testId}>
      <button
        type="button"
        className={s.scrim}
        aria-label="Đóng"
        tabIndex={-1}
        data-testid={testId ? `${testId}-scrim` : undefined}
        onClick={onClose}
      />
      <div
        className={s.panel}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        ref={panelRef}
        tabIndex={-1}
      >
        <div className={s.handle} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={() => (dragY.current = null)} onPointerCancel={() => (dragY.current = null)}>
          <div className={s.handleBar} />
        </div>
        {title != null && (
          <div className={s.titleRow}>
            <h2 className={`t-headline-small ${s.title}`}>{title}</h2>
            <IconButton icon={<X size={22} strokeWidth={2} aria-hidden />} label="Đóng" onClick={onClose} />
          </div>
        )}
        <div className={s.body}>{children}</div>
      </div>
    </div>
  );
}
