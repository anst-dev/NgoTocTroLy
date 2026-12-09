/**
 * Web Speech Recognition (tính năng Web thêm, Android không có) — nhận dạng giọng nói
 * miễn phí khi chưa nối Gemini. Thiếu API → isAvailable false, mọi hàm no-op.
 */
import type { SpeechRecognizer } from '../app/contracts';

interface SRItem {
  transcript: string;
}
interface SRResult {
  readonly length: number;
  isFinal: boolean;
  [index: number]: SRItem;
}
interface SRResultList {
  readonly length: number;
  [index: number]: SRResult;
}
interface SREvent {
  results: SRResultList;
}
interface SRLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SREvent) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SRCtor = new () => SRLike;

const END_TIMEOUT_MILLIS = 1500; // onend có thể không bắn trên vài trình duyệt

function getCtor(): SRCtor | null {
  const g = globalThis as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition ?? null;
}

export function createSpeechRecognizer(): SpeechRecognizer {
  const Ctor = getCtor();
  let rec: SRLike | null = null;
  let finalText = '';
  let interimText = '';
  let aborted = false;

  // Mỗi sự kiện result mang danh sách kết quả tích lũy của cả phiên → ghép final + interim
  const extract = (ev: SREvent): void => {
    let final = '';
    let interim = '';
    for (let i = 0; i < ev.results.length; i++) {
      const r = ev.results[i];
      let text = '';
      for (let j = 0; j < r.length; j++) text += r[j].transcript;
      if (r.isFinal) final += text;
      else interim += text;
    }
    finalText = final;
    interimText = interim;
  };

  const begin = (): void => {
    if (!Ctor) return;
    cancel(); // Instance cũ không restart được → hủy hẳn rồi tạo mới
    aborted = false;
    finalText = '';
    interimText = '';
    const r = new Ctor();
    r.lang = 'vi-VN';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (ev) => {
      if (!aborted) extract(ev);
    };
    r.onerror = () => {
      // Lỗi chỉ để phiên trả '' — không ném ra ngoài
    };
    rec = r;
    try {
      r.start();
    } catch {
      rec = null;
    }
  };

  const finish = (): Promise<string> => {
    const r = rec;
    if (!r) return Promise.resolve('');
    return new Promise<string>((resolve) => {
      let done = false;
      const complete = (): void => {
        if (done) return;
        done = true;
        clearTimeout(guard);
        r.onend = null;
        r.onresult = null;
        r.onerror = null;
        rec = null;
        resolve(aborted ? '' : (finalText + interimText).trim());
      };
      const guard = setTimeout(complete, END_TIMEOUT_MILLIS);
      r.onend = () => complete();
      try {
        r.stop();
      } catch {
        complete();
      }
    });
  };

  function cancel(): void {
    aborted = true;
    const r = rec;
    rec = null;
    finalText = '';
    interimText = '';
    try {
      r?.abort();
    } catch {
      // Ignored
    }
  }

  return { isAvailable: Ctor !== null, begin, finish, cancel };
}
