/**
 * Port của VietnameseTtsManager.kt — đọc giọng tiếng Việt bằng Web Speech Synthesis.
 * Tốc độ 0.94 (như Android setSpeechRate(0.94f)) để người lớn tuổi nghe rõ từng câu.
 */
import type { Store } from '../lib/store';
import type { SpeechSynthesizer } from '../app/contracts';

export interface SpeechVoice {
  name: string;
  lang: string;
}

export interface SpeechUtteranceLike {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  voice: SpeechVoice | null;
  onend: (() => void) | null;
  onerror: ((event?: unknown) => void) | null;
}

/** Cửa sổ SpeechSynthesis tối giản — cho inject mock trong test. */
export interface SpeechEnv {
  /** null → mọi hàm đọc đều no-op an toàn. */
  readonly synthesis: {
    getVoices(): SpeechVoice[];
    speak(utterance: SpeechUtteranceLike): void;
    cancel(): void;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  } | null;
  newUtterance(text: string): SpeechUtteranceLike;
}

const RATE = 0.94;
const MAX_CHUNK = 220;

/** Store cho giá trị nguyên thủy (createStore chỉ nhận object). */
function primitiveStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (patch) => {
      const next = (typeof patch === 'function' ? patch(value) : patch) as T;
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((fn) => fn());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function defaultSpeechEnv(): SpeechEnv {
  const synth: SpeechSynthesis | null = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
  return {
    synthesis: synth
      ? {
          getVoices: () => synth.getVoices(),
          speak: (utt) => synth.speak(utt as unknown as SpeechSynthesisUtterance),
          cancel: () => synth.cancel(),
          addEventListener: (type, listener) => synth.addEventListener(type, listener),
          removeEventListener: (type, listener) => synth.removeEventListener(type, listener),
        }
      : null,
    newUtterance: (text) =>
      typeof SpeechSynthesisUtterance === 'function'
        ? (new SpeechSynthesisUtterance(text) as unknown as SpeechUtteranceLike)
        : { text, lang: '', rate: 1, pitch: 1, voice: null, onend: null, onerror: null },
  };
}

/** Chia đoạn ≤220 ký tự theo ranh giới câu (giữ dấu câu) — tránh Chrome/iOS cắt đọc giữa chừng. */
export function splitChunks(text: string): string[] {
  const out: string[] = [];
  let current = '';
  for (const part of text.split(/(?<=[.!?…\n])/)) {
    if (!part) continue;
    if ((current + part).length <= MAX_CHUNK) {
      current += part;
      continue;
    }
    if (current) out.push(current);
    let rest = part;
    // Câu đơn vượt 220 ký tự → cắt tại khoảng trắng gần nhất trong cửa sổ
    while (rest.length > MAX_CHUNK) {
      const cut = Math.max(rest.lastIndexOf(' ', MAX_CHUNK), MAX_CHUNK);
      out.push(rest.slice(0, cut));
      rest = rest.slice(cut).trimStart();
    }
    current = rest;
  }
  if (current) out.push(current);
  return out;
}

export function createTts(env: SpeechEnv = defaultSpeechEnv()): SpeechSynthesizer {
  const synth = env.synthesis;
  const isSpeaking = primitiveStore(false);
  const speakingMessageId = primitiveStore<string | null>(null);

  let disposed = false;
  let turn = 0; // Token lượt đọc: onend/onerror của utterance cũ (đã cancel) không được đổi trạng thái lượt mới
  let chunks: string[] = [];
  let cursor = 0;
  let voice: SpeechVoice | null = null;

  const pickVoice = (): void => {
    const voices = synth?.getVoices() ?? [];
    const vi = voices.filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('vi'));
    voice =
      vi.find((v) => /vietnamese/i.test(v.name)) ??
      vi.find((v) => /google|natural|premium/i.test(v.name)) ??
      (vi[0] ?? null);
  };

  const finishTurn = (myTurn: number, messageId: string): void => {
    if (myTurn !== turn) return;
    isSpeaking.set(false);
    if (speakingMessageId.get() === messageId) speakingMessageId.set(null);
  };

  // Đọc TUẦN TỰ: onend của đoạn này mới đọc đoạn sau
  const speakNext = (myTurn: number, messageId: string): void => {
    if (myTurn !== turn || !synth) return;
    if (cursor >= chunks.length) {
      finishTurn(myTurn, messageId);
      return;
    }
    const utt = env.newUtterance(chunks[cursor++]);
    utt.lang = 'vi-VN'; // Không có giọng vi → vẫn đọc với lang vi-VN (giống fallback Android)
    utt.rate = RATE;
    utt.pitch = 1;
    pickVoice(); // Danh sách voice tải async — chọn lại trước mỗi đoạn
    utt.voice = voice;
    utt.onend = () => speakNext(myTurn, messageId);
    utt.onerror = () => finishTurn(myTurn, messageId);
    try {
      synth.speak(utt);
    } catch {
      finishTurn(myTurn, messageId); // Chrome có thể ném ngay sau cancel
    }
  };

  const stop = (): void => {
    turn += 1; // Vô hiệu token của lượt cũ
    chunks = [];
    cursor = 0;
    try {
      synth?.cancel();
    } catch {
      // Ignored
    }
    isSpeaking.set(false);
    speakingMessageId.set(null);
  };

  const speak = (text: string, messageId: string): void => {
    if (disposed || !synth || !text.trim()) return;
    stop();
    const myTurn = ++turn;
    chunks = splitChunks(text);
    cursor = 0;
    isSpeaking.set(true);
    speakingMessageId.set(messageId);
    speakNext(myTurn, messageId);
  };

  const toggleSpeak = (text: string, messageId: string): void => {
    if (isSpeaking.get() && speakingMessageId.get() === messageId) stop();
    else speak(text, messageId);
  };

  const shutdown = (): void => {
    stop();
    disposed = true;
    if (synth) synth.removeEventListener('voiceschanged', onVoicesChanged);
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerup', unlock, true);
      window.removeEventListener('touchend', unlock, true);
    }
  };

  // Danh sách voice tải async → chọn lại khi sẵn sàng
  const onVoicesChanged = (): void => {
    pickVoice();
  };
  if (synth) synth.addEventListener('voiceschanged', onVoicesChanged);

  // Mở khóa audio iOS/Chrome: lượt đọc nằm ngoài thao tác chạm bị chặn nếu chưa từng speak trong gesture
  let unlocked = false;
  const unlock = (): void => {
    if (unlocked || disposed || !synth) return;
    unlocked = true;
    try {
      synth.speak(env.newUtterance(''));
      synth.cancel();
    } catch {
      // Ignored
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerup', unlock, true);
      window.removeEventListener('touchend', unlock, true);
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerup', unlock, true);
    window.addEventListener('touchend', unlock, true);
  }

  return { isSpeaking, speakingMessageId, speak, toggleSpeak, stop, shutdown };
}
