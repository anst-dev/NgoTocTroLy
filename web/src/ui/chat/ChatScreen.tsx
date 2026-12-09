/**
 * Màn hình hội thoại — port của ui/chat/ChatScreen.kt (phần ChatPaneContent;
 * TopBar và Snackbar thuộc shell, ProfileAdminSheet thuộc W2d3).
 */
import { useEffect, useRef } from 'react';
import { CircleStop, Info, Volume2, X } from 'lucide-react';
import type { ChatMessage } from '../../domain/types';
import type { Controller } from '../../app/contracts';
import { useApp, useAppState } from '../../app/context';
import { useStore } from '../../lib/store';
import { IconButton } from '../prims';
import { RichCardRenderer } from '../cards';
import { useWindowSizeClass } from '../shell/BottomNav';
import { VoiceInputBar } from './VoiceInputBar';
import s from './chat.module.css';

/** Nội dung tab CHAT: banner AI mẫu + danh sách tin nhắn + thanh nhập giọng nói. */
export function ChatPaneContent() {
  const controller = useApp();
  const state = useAppState();
  const speakingMessageId = useStore(controller.tts.speakingMessageId, (v) => v);
  const sizeClass = useWindowSizeClass();
  const listRef = useRef<HTMLDivElement | null>(null);

  // Tự động cuộn xuống tin nhắn mới nhất (như LaunchedEffect(messages.size, isProcessing))
  useEffect(() => {
    const el = listRef.current;
    if (!el || el.childElementCount === 0) return;
    const last = el.lastElementChild as HTMLElement;
    try {
      if (typeof last.scrollIntoView === 'function') last.scrollIntoView({ behavior: 'smooth', block: 'end' });
    } catch {
      // jsdom không hỗ trợ scrollIntoView
    }
    el.scrollTop = el.scrollHeight;
  }, [state.messages.length, state.isProcessing]);

  return (
    <div
      className={`${s.root} ${
        sizeClass === 'compact' ? s.sizeCompact : sizeClass === 'medium' ? s.sizeMedium : s.sizeExpanded
      }`}
    >
      <div className={s.center}>
        <div className={s.col}>
          {!state.isCloudGeminiConnected && state.showAiNoticeBanner && (
            <div className={s.noticeSlot}>
              <AiPlaceholderNoticeBanner onDismiss={() => controller.dismissAiNoticeBanner()} />
            </div>
          )}
          <div className={s.list} data-testid="chat_message_list" ref={listRef}>
            {state.messages.map((message) => (
              <ChatMessageRow
                key={message.id}
                message={message}
                activeMemberId={state.activeMember?.id ?? null}
                isAdminOrElder={state.isAdminOrElder}
                speakingMessageId={speakingMessageId}
                controller={controller}
              />
            ))}
            {state.isProcessing && <AssistantTypingRow />}
          </div>
        </div>
      </div>
      <VoiceInputBar />
    </div>
  );
}

/** Thông báo minh bạch về chế độ AI mẫu (khi chưa nối Firebase AI Logic). */
function AiPlaceholderNoticeBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className={s.notice} data-testid="ai_placeholder_notice_banner">
      <Info size={20} strokeWidth={2} aria-hidden style={{ color: 'var(--on-secondary-container)', flex: 'none' }} />
      <div className={s.noticeTexts}>
        <p className={`t-label-large ${s.noticeTitle}`}>Chế độ AI mẫu (Dữ liệu gia phả nội bộ)</p>
        <p className={`t-body-small ${s.noticeBody}`}>
          Trợ lý Gemini trực tuyến cần kết nối Firebase AI Logic. Hiện ứng dụng đang dùng AI mẫu xử lý 6 công cụ thật
          trên cơ sở dữ liệu cục bộ, sẵn sàng nối RAG nội bộ.
        </p>
      </div>
      <IconButton
        icon={<X size={18} strokeWidth={2} aria-hidden />}
        label="Đóng thông báo"
        testId="dismiss_ai_notice_button"
        style={{ color: 'var(--on-secondary-container)' }}
        onClick={onDismiss}
      />
    </div>
  );
}

function ChatMessageRow({
  message,
  activeMemberId,
  isAdminOrElder,
  speakingMessageId,
  controller,
}: {
  message: ChatMessage;
  activeMemberId: string | null;
  isAdminOrElder: boolean;
  speakingMessageId: string | null;
  controller: Controller;
}) {
  if (message.sender === 'USER') {
    return (
      <div className={s.rowUser}>
        <div className={`t-body-large ${s.bubbleUser}`}>{message.text}</div>
      </div>
    );
  }

  const isSpeakingThis = speakingMessageId === message.id;
  const speakToggle = (textToRead: string) => controller.toggleSpeakMessage(message.id, textToRead);

  return (
    <div className={s.colAssistant}>
      {/* Bong bóng lời dẫn của Trợ lý Ngô Tộc AI */}
      <div className={s.bubbleAssistant}>
        <div className={s.assistantHead}>
          <p className={`t-body-large ${s.assistantText}`}>{message.text}</p>
          <IconButton
            icon={
              isSpeakingThis ? (
                <CircleStop size={24} strokeWidth={2} aria-hidden />
              ) : (
                <Volume2 size={24} strokeWidth={2} aria-hidden />
              )
            }
            label="Đọc to nội dung này"
            testId={`speak_message_${message.id}`}
            style={{ color: isSpeakingThis ? 'var(--secondary)' : 'var(--primary)' }}
            onClick={() => speakToggle(message.speechText)}
          />
        </div>

        {/* Nhãn công cụ thật đã gọi & trạng thái AI mẫu (minh bạch) */}
        {(message.toolUsed !== null || message.isSampleAiOutput) && (
          <div className={s.metaRow}>
            {message.toolUsed !== null && (
              <span className={`t-label-small ${s.toolChip}`}>{`Tool: ${message.toolUsed}`}</span>
            )}
            {message.isSampleAiOutput && (
              <span className={`t-label-small ${s.sampleLabel}`}>AI mẫu • Cần Firebase cho Gemini</span>
            )}
          </div>
        )}
      </div>

      {/* Trình render Rich Card động (7 loại thẻ tương tác ngoài TEXT) */}
      {message.payload.uiType !== 'TEXT' && (
        <RichCardRenderer
          messageId={message.id}
          payload={message.payload}
          activeMemberId={activeMemberId}
          isAdminOrElder={isAdminOrElder}
          speakingMessageId={speakingMessageId}
          onTetRsvpSelected={(scheduleId, status) => controller.onTetRsvpSelected(message.id, scheduleId, status)}
          onToggleSupportResolved={(requestId) => controller.onToggleSupportResolved(message.id, requestId)}
          onTogglePlayAudio={speakToggle}
          onConfirmWrite={() => void controller.onConfirmWriteAction(message.id)}
          onCancelWrite={() => controller.onCancelWriteAction(message.id)}
        />
      )}
    </div>
  );
}

/** Dòng "Trợ lý đang tra cứu" khi chờ phản hồi AI. */
function AssistantTypingRow() {
  return (
    <div className={s.typing}>
      <span className={s.spinner} aria-hidden />
      <span className={`t-body-medium ${s.typingText}`}>{'Đang tra cứu sổ gia phả & kho tri thức…'}</span>
    </div>
  );
}
