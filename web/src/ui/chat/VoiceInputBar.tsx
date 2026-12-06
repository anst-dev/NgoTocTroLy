/**
 * Thanh nhập giọng nói đáy màn hình chat — port của ui/chat/components/VoiceInputBar.kt
 * (VoiceChatBottomBar + PushToTalkMicButton + RecordingWaveformBanner).
 * Viewport/IME do shell quản lý, component này chỉ chừa safe-area.
 */
import { useRef } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { BookOpen, CalendarDays, Mic, PartyPopper, SendHorizontal, UsersRound } from 'lucide-react';
import { useApp, useAppState } from '../../app/context';
import { useStore } from '../../lib/store';
import { useWindowSizeClass } from '../shell/BottomNav';
import { AssistChip, IconButton, TextField } from '../prims';
import s from './voiceInputBar.module.css';

const WAVE_WEIGHTS = [0.45, 0.75, 1, 0.85, 1, 0.7, 0.5];

const QUICK_CHIPS = [
  { id: 'chip_memorials', query: 'Giỗ sắp tới', Icon: CalendarDays },
  { id: 'chip_tet', query: 'Lịch chúc Tết', Icon: PartyPopper },
  { id: 'chip_mentor', query: 'Tìm Mentor', Icon: UsersRound },
  { id: 'chip_history', query: 'Nghe lịch sử họ Ngô', Icon: BookOpen },
] as const;

export function VoiceInputBar() {
  const controller = useApp();
  const { inputText, isProcessing } = useAppState();
  const sizeClass = useWindowSizeClass();
  const isRecording = useStore(controller.recorder.isRecording, (v) => v);
  const amplitude = useStore(controller.recorder.amplitude, (v) => v);
  const elapsedMillis = useStore(controller.recorder.elapsedMillis, (v) => v);
  // Đang giữ nút PTT (trạng thái cục bộ — controller tự chặn tap quá ngắn)
  const pressedRef = useRef(false);

  const beginPress = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    pressedRef.current = true;
    // Giữ sự kiện khi con trỏ trượt ra ngoài nút
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // jsdom / thiết bị không có Pointer Capture
    }
    void controller.beginVoiceRecording();
  };
  const endPress = (cancel: boolean) => {
    if (!pressedRef.current) return;
    pressedRef.current = false;
    if (cancel) controller.cancelVoiceRecording();
    else void controller.finishVoiceRecording();
  };

  // Enter (không Shift) gửi tin nhắn, Shift+Enter xuống dòng
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      controller.sendCurrentInput();
    }
  };

  const seconds = Math.trunc(elapsedMillis / 1000);
  const tenths = Math.trunc((elapsedMillis % 1000) / 100);
  const pttAmp = isRecording ? Math.min(Math.max(amplitude, 0.15), 1) : 0;

  return (
    <div className={`${s.bar}${sizeClass === 'expanded' ? ` ${s.barExpanded}` : ''}`}>
      {/* 4 Quick Action Chips cuộn ngang phía trên ô nhập */}
      <div className={s.chipRow} data-testid="quick_action_chips_row">
        {QUICK_CHIPS.map(({ id, query, Icon }) => (
          <AssistChip
            key={id}
            testId={id}
            disabled={isProcessing || isRecording}
            icon={<Icon size={19} strokeWidth={2} aria-hidden />}
            onClick={() => controller.sendTextQuery(query)}
          >
            {query}
          </AssistChip>
        ))}
      </div>

      {/* Thanh sóng âm trực tiếp khi đang bấm giữ Push-to-Talk */}
      {isRecording && (
        <div className={s.recordSlot}>
          <div className={s.recordBanner} data-testid="recording_waveform_banner">
            <div className={s.waveArea}>
              <div className={s.wave} aria-hidden>
                {WAVE_WEIGHTS.map((weight, i) => {
                  const fraction = Math.min(Math.max(0.25 + amplitude * weight * 0.75, 0.2), 1);
                  return <span key={i} className={s.waveBar} style={{ height: `${Math.round(fraction * 100)}%` }} />;
                })}
              </div>
              <span className={`t-label-large ${s.recordHint}`}>{'Đang ghi âm (.m4a)… thả tay để gửi'}</span>
            </div>
            <span className={`t-label-large ${s.recordClock}`}>{`${seconds}.${tenths}s`}</span>
          </div>
        </div>
      )}

      {/* Hàng nhập liệu bên trái + Nút Push-to-Talk cỡ lớn nổi bật bên phải */}
      <div className={s.inputRow}>
        <div className={s.inputField}>
          <TextField
            value={inputText}
            onChange={(text) => controller.onInputTextChanged(text)}
            placeholder="Hỏi ngày giỗ, vai vế, lịch Tết…"
            multiline
            rows={1}
            maxRows={3}
            disabled={isRecording}
            testId="chat_text_input"
            trailingIcon={
              inputText.trim() !== '' && !isRecording ? (
                <IconButton
                  icon={<SendHorizontal size={24} strokeWidth={2} aria-hidden />}
                  label="Gửi tin nhắn"
                  testId="send_text_button"
                  disabled={isProcessing}
                  style={{ color: 'var(--primary)' }}
                  onClick={() => controller.sendCurrentInput()}
                />
              ) : undefined
            }
            onKeyDown={onKeyDown}
          />
        </div>

        <button
          type="button"
          className={`${s.ptt}${isRecording ? ` ${s.pttRecording}` : ''}`}
          aria-label="Giữ để nói câu hỏi với trợ lý Ngô Tộc AI"
          data-testid="push_to_talk_button"
          style={{ '--amp': pttAmp } as CSSProperties}
          onPointerDown={beginPress}
          onPointerUp={() => endPress(false)}
          onPointerLeave={() => endPress(false)}
          onPointerCancel={() => endPress(true)}
        >
          {isRecording && (
            <>
              <span className={`${s.pttRipple} ${s.pttRippleOuter}`} />
              <span className={`${s.pttRipple} ${s.pttRippleInner}`} />
            </>
          )}
          <Mic size={30} strokeWidth={2.2} color="#fff" aria-hidden />
        </button>
      </div>
    </div>
  );
}
