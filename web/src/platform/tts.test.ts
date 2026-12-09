import { describe, expect, it, vi } from 'vitest';
import { createTts, splitChunks, type SpeechEnv, type SpeechUtteranceLike } from './tts';

interface Harness {
  tts: ReturnType<typeof createTts>;
  spoken: SpeechUtteranceLike[];
  cancel: ReturnType<typeof vi.fn>;
}

function makeTts(voices: { name: string; lang: string }[] = []): Harness {
  const spoken: SpeechUtteranceLike[] = [];
  const cancel = vi.fn();
  let voiceList = voices;
  const env: SpeechEnv = {
    synthesis: {
      getVoices: () => voiceList,
      speak: (utt) => {
        spoken.push(utt);
      },
      cancel,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    newUtterance: (text) => ({ text, lang: '', rate: 1, pitch: 1, voice: null, onend: null, onerror: null }),
  };
  return { tts: createTts(env), spoken, cancel };
}

describe('splitChunks', () => {
  it('giữ nguyên văn bản ngắn thành 1 đoạn', () => {
    expect(splitChunks('Câu ngắn. Câu hai!')).toEqual(['Câu ngắn. Câu hai!']);
  });

  it('chia theo ranh giới câu khi vượt 220 ký tự', () => {
    const text = `${'A'.repeat(150)}. ${'B'.repeat(150)}.`;
    const chunks = splitChunks(text);
    expect(chunks).toHaveLength(2);
    expect(chunks[0].endsWith('.')).toBe(true);
    expect(text).toBe(chunks.join(''));
  });

  it('cắt câu đơn quá dài tại khoảng trắng', () => {
    const chunks = splitChunks(`${'từ '.repeat(200)}kết`);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(220);
    expect(chunks.join(' ')).toContain('kết');
  });
});

describe('createTts', () => {
  it('chọn giọng tiếng Việt ưu tiên tên Google/Vietnamese', () => {
    const h = makeTts([
      { name: 'Microsoft Zira - English', lang: 'en-US' },
      { name: 'Nữ miền Bắc', lang: 'vi_VN' },
      { name: 'Google Tiếng Việt', lang: 'vi-VN' },
    ]);
    h.tts.speak('Chào ông', 'm1');
    expect(h.spoken[0].voice?.name).toBe('Google Tiếng Việt');
    expect(h.spoken[0].lang).toBe('vi-VN');
    expect(h.spoken[0].rate).toBe(0.94);
    expect(h.spoken[0].pitch).toBe(1);
  });

  it('ưu tiên tên chứa "vietnamese" trước giọng vi thường', () => {
    const h = makeTts([
      { name: 'Ha Noi', lang: 'vi-VN' },
      { name: 'Vietnamese Natural', lang: 'vi-VN' },
    ]);
    h.tts.speak('Chào bà', 'm1');
    expect(h.spoken[0].voice?.name).toBe('Vietnamese Natural');
  });

  it('không có giọng vi → voice null nhưng vẫn đọc với lang vi-VN', () => {
    const h = makeTts([{ name: 'English', lang: 'en-US' }]);
    h.tts.speak('Giỗ tổ', 'm1');
    expect(h.spoken[0].voice).toBeNull();
    expect(h.spoken[0].lang).toBe('vi-VN');
  });

  it('speak chia đoạn và đọc tuần tự theo onend, trạng thái đúng từng bước', () => {
    const h = makeTts();
    h.tts.speak(`${'A'.repeat(150)}. ${'B'.repeat(150)}.`, 'm1');
    expect(h.spoken).toHaveLength(1);
    expect(h.tts.isSpeaking.get()).toBe(true);
    expect(h.tts.speakingMessageId.get()).toBe('m1');

    h.spoken[0].onend?.();
    expect(h.spoken).toHaveLength(2);
    expect(h.tts.isSpeaking.get()).toBe(true);
    expect(h.tts.speakingMessageId.get()).toBe('m1');

    h.spoken[1].onend?.();
    expect(h.tts.isSpeaking.get()).toBe(false);
    expect(h.tts.speakingMessageId.get()).toBeNull();
    expect(h.spoken).toHaveLength(2);
  });

  it('onerror giữa chừng kết thúc lượt đọc', () => {
    const h = makeTts();
    h.tts.speak('Một. Hai. Ba.', 'm1');
    h.spoken[0].onerror?.();
    expect(h.tts.isSpeaking.get()).toBe(false);
    expect(h.tts.speakingMessageId.get()).toBeNull();
  });

  it('toggleSpeak cùng messageId → stop; khác messageId → đọc lượt mới', () => {
    const h = makeTts();
    h.tts.speak('Xin chào', 'm1');
    h.tts.toggleSpeak('Xin chào', 'm1');
    expect(h.tts.isSpeaking.get()).toBe(false);
    expect(h.tts.speakingMessageId.get()).toBeNull();

    h.tts.toggleSpeak('Câu khác', 'm2');
    expect(h.spoken).toHaveLength(2);
    expect(h.tts.speakingMessageId.get()).toBe('m2');
    expect(h.tts.isSpeaking.get()).toBe(true);
  });

  it('stop() gọi cancel và reset store; onend của utterance cũ bị bỏ qua', () => {
    const h = makeTts();
    h.tts.speak('Một. Hai.', 'm1'); // speak() tự gọi stop() lần 1
    h.tts.stop();
    expect(h.cancel).toHaveBeenCalledTimes(2);
    expect(h.tts.isSpeaking.get()).toBe(false);
    expect(h.tts.speakingMessageId.get()).toBeNull();

    const before = h.spoken.length;
    h.spoken[0].onend?.(); // Token cũ đã vô hiệu
    expect(h.spoken).toHaveLength(before);
    expect(h.tts.isSpeaking.get()).toBe(false);
  });

  it('text rỗng không gọi speak lẫn cancel', () => {
    const h = makeTts();
    h.tts.speak('', 'm1');
    h.tts.speak('   ', 'm1');
    expect(h.spoken).toHaveLength(0);
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it('shutdown ngừng mọi hoạt động', () => {
    const h = makeTts([{ name: 'vi voice', lang: 'vi-VN' }]);
    h.tts.shutdown();
    expect(h.cancel).toHaveBeenCalledTimes(1);
    h.tts.speak('Sau shutdown', 'm1');
    expect(h.spoken).toHaveLength(0);
  });
});
