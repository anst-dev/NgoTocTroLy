/**
 * Test màn hình Chat + thanh nhập giọng nói (port hành vi của ChatScreen.kt / VoiceInputBar.kt).
 * RichCardRenderer được mock để kiểm chứng cách ChatScreen truyền props.
 */
import { act, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChatPaneContent } from './ChatScreen';
import { makeMemorial, makeMessage, renderWithApp } from './testUtils';

vi.mock('../cards', () => ({
  RichCardRenderer: (props: { messageId: string; payload: { uiType: string } }) => (
    <div data-testid="rich_card_spy" data-message-id={props.messageId} data-ui-type={props.payload.uiType} />
  ),
}));

describe('Chat UI', () => {
  it('1. Hiện 4 quick chips đúng nhãn; chip "Giỗ sắp tới" gọi sendTextQuery', () => {
    const { controller, getByTestId } = renderWithApp(<ChatPaneContent />);
    expect(getByTestId('chip_memorials')).toHaveTextContent('Giỗ sắp tới');
    expect(getByTestId('chip_tet')).toHaveTextContent('Lịch chúc Tết');
    expect(getByTestId('chip_mentor')).toHaveTextContent('Tìm Mentor');
    expect(getByTestId('chip_history')).toHaveTextContent('Nghe lịch sử họ Ngô');
    fireEvent.click(getByTestId('chip_memorials'));
    expect(controller.sendTextQuery).toHaveBeenCalledWith('Giỗ sắp tới');
  });

  it('2. Gõ chữ → onInputTextChanged nhận chuỗi, hiện nút Gửi; click → sendCurrentInput', () => {
    const { controller, getByTestId, queryByTestId } = renderWithApp(<ChatPaneContent />);
    expect(queryByTestId('send_text_button')).toBeNull();
    fireEvent.change(getByTestId('chat_text_input'), { target: { value: 'Giỗ cụ tổ ngày nào?' } });
    expect(controller.onInputTextChanged).toHaveBeenCalledWith('Giỗ cụ tổ ngày nào?');
    const send = getByTestId('send_text_button');
    fireEvent.click(send);
    expect(controller.sendCurrentInput).toHaveBeenCalledTimes(1);
  });

  it('3. Nhấn Enter trong ô nhập → sendCurrentInput (không reload)', () => {
    const { controller, getByTestId } = renderWithApp(<ChatPaneContent />);
    const input = getByTestId('chat_text_input');
    fireEvent.change(input, { target: { value: 'Tìm mentor roof' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(controller.sendCurrentInput).toHaveBeenCalledTimes(1);
    expect(controller.sendTextQuery).not.toHaveBeenCalled();
  });

  it('4. USER bong bóng riêng; ASSISTANT có chip Tool và nhãn AI mẫu', () => {
    const messages = [
      makeMessage({ id: 'u1', sender: 'USER', text: 'Giỗ sắp tới có những ai?' }),
      makeMessage({
        id: 'a1',
        text: 'Dạ, sắp tới họ mình có 2 ngày giỗ.',
        toolUsed: 'get_upcoming_memorials(days_ahead=45)',
        isSampleAiOutput: true,
      }),
    ];
    const { getByText } = renderWithApp(<ChatPaneContent />, { messages });
    expect(getByText('Giỗ sắp tới có những ai?')).toBeInTheDocument();
    expect(getByText('Dạ, sắp tới họ mình có 2 ngày giỗ.')).toBeInTheDocument();
    expect(getByText('Tool: get_upcoming_memorials(days_ahead=45)')).toBeInTheDocument();
    expect(getByText('AI mẫu • Cần Firebase cho Gemini')).toBeInTheDocument();
  });

  it('5. ASSISTANT payload MEMORIAL_CARD → RichCardRenderer nhận đúng messageId/payload', () => {
    // Cùng lúc có 1 tin MEMORIAL_CARD và 1 tin TEXT — chỉ card mới qua RichCardRenderer
    const messages = [
      makeMessage({
        id: 'a2',
        text: 'Đây là ngày giỗ sắp tới.',
        payload: { uiType: 'MEMORIAL_CARD', memorials: [makeMemorial()] },
      }),
      makeMessage({ id: 'a3', text: 'Chúc muộn chưa?' }),
    ];
    const { getByTestId, getAllByTestId, getByText } = renderWithApp(<ChatPaneContent />, { messages });
    const spy = getByTestId('rich_card_spy');
    expect(spy).toHaveAttribute('data-message-id', 'a2');
    expect(spy).toHaveAttribute('data-ui-type', 'MEMORIAL_CARD');
    expect(getByText('Đây là ngày giỗ sắp tới.')).toBeInTheDocument();
    expect(getByText('Chúc muộn chưa?')).toBeInTheDocument();
    expect(getAllByTestId('rich_card_spy')).toHaveLength(1);
  });

  it('6. isProcessing → hiện typing indicator "Đang tra cứu sổ gia phả & kho tri thức…"', () => {
    const { getByText } = renderWithApp(<ChatPaneContent />, { isProcessing: true });
    expect(getByText('Đang tra cứu sổ gia phả & kho tri thức…')).toBeInTheDocument();
  });

  it('7. Banner AI mẫu hiện đúng tiêu đề; bấm X → dismissAiNoticeBanner', () => {
    const { controller, getByTestId } = renderWithApp(<ChatPaneContent />);
    const banner = getByTestId('ai_placeholder_notice_banner');
    expect(banner).toHaveTextContent('Chế độ AI mẫu (Dữ liệu gia phả nội bộ)');
    expect(banner).toHaveTextContent('Trợ lý Gemini trực tuyến cần kết nối Firebase AI Logic.');
    fireEvent.click(getByTestId('dismiss_ai_notice_button'));
    expect(controller.dismissAiNoticeBanner).toHaveBeenCalledTimes(1);
  });

  it('8. PTT: pointerdown → beginVoiceRecording; pointerup → finishVoiceRecording', () => {
    const { controller, getByTestId } = renderWithApp(<ChatPaneContent />);
    const ptt = getByTestId('push_to_talk_button');
    fireEvent.pointerDown(ptt, { pointerId: 1 });
    expect(controller.beginVoiceRecording).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(ptt, { pointerId: 1 });
    expect(controller.finishVoiceRecording).toHaveBeenCalledTimes(1);
    expect(controller.cancelVoiceRecording).not.toHaveBeenCalled();
  });

  it('9. isRecording + amplitude 0.5 + elapsed 2300ms → banner sóng âm hiện "2.3s"', () => {
    const { getByTestId, recorder } = renderWithApp(<ChatPaneContent />);
    act(() => {
      recorder.isRecording.set(true);
      recorder.amplitude.set(0.5);
      recorder.elapsedMillis.set(2300);
    });
    const banner = getByTestId('recording_waveform_banner');
    expect(banner).toHaveTextContent('Đang ghi âm (.m4a)… thả tay để gửi');
    expect(banner).toHaveTextContent('2.3s');
  });
});
