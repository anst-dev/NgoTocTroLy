import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSpeechRecognizer } from './speechRecognition';

interface FakeResultItem {
  transcript: string;
}
interface FakeResult {
  isFinal: boolean;
  length: number;
  0: FakeResultItem;
}
interface EmitArg {
  transcript: string;
  isFinal: boolean;
}

class FakeSR {
  static latest: FakeSR | null = null;
  static silentStop = false;
  lang = '';
  continuous = false;
  interimResults = false;
  started = false;
  stopped = false;
  aborted = false;
  onresult: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeSR.latest = this;
  }
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
    if (!FakeSR.silentStop) this.onend?.();
  }
  abort(): void {
    this.aborted = true;
  }
  /** Mô phỏng sự kiện result (danh sách kết quả tích lũy của phiên). */
  emit(items: EmitArg[]): void {
    const results: Record<number, FakeResult> = {};
    items.forEach((item, i) => {
      results[i] = { isFinal: item.isFinal, length: 1, 0: { transcript: item.transcript } };
    });
    this.onresult?.({ results: { ...results, length: items.length } });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  FakeSR.silentStop = false;
  FakeSR.latest = null;
});

describe('createSpeechRecognizer', () => {
  it('có API → begin cấu hình vi-VN + gom transcript + finish resolve', async () => {
    vi.stubGlobal('SpeechRecognition', FakeSR);
    const rec = createSpeechRecognizer();
    expect(rec.isAvailable).toBe(true);

    rec.begin();
    const sr = FakeSR.latest!;
    expect(sr.lang).toBe('vi-VN');
    expect(sr.continuous).toBe(true);
    expect(sr.interimResults).toBe(true);
    expect(sr.started).toBe(true);

    sr.emit([
      { transcript: 'Giỗ', isFinal: true },
      { transcript: ' sắp tới', isFinal: true },
    ]);
    const pending = rec.finish();
    expect(sr.stopped).toBe(true);
    await expect(pending).resolves.toBe('Giỗ sắp tới');
  });

  it('ghép cả phần interim khi finish', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeSR);
    const rec = createSpeechRecognizer();
    rec.begin();
    FakeSR.latest!.emit([
      { transcript: 'Giỗ', isFinal: true },
      { transcript: ' sắp', isFinal: false },
    ]);
    await expect(rec.finish()).resolves.toBe('Giỗ sắp');
  });

  it('onend không bắn → finish vẫn resolve sau 1500ms', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('SpeechRecognition', FakeSR);
    const rec = createSpeechRecognizer();
    rec.begin();
    FakeSR.latest!.emit([{ transcript: 'Không nghe rõ', isFinal: false }]);
    FakeSR.silentStop = true;
    const pending = rec.finish();
    await vi.advanceTimersByTimeAsync(1500);
    await expect(pending).resolves.toBe('Không nghe rõ');
  });

  it('cancel bỏ qua kết quả → finish resolve rỗng', async () => {
    vi.stubGlobal('SpeechRecognition', FakeSR);
    const rec = createSpeechRecognizer();
    rec.begin();
    const sr = FakeSR.latest!;
    sr.emit([{ transcript: 'Bị hủy', isFinal: true }]);
    rec.cancel();
    expect(sr.aborted).toBe(true);
    await expect(rec.finish()).resolves.toBe('');
  });

  it('begin tạo instance mới, instance cũ bị hủy', async () => {
    vi.stubGlobal('SpeechRecognition', FakeSR);
    const rec = createSpeechRecognizer();
    rec.begin();
    const first = FakeSR.latest!;
    rec.begin();
    const second = FakeSR.latest!;
    expect(second).not.toBe(first);
    expect(first.aborted).toBe(true);
    expect(second.started).toBe(true);
    await expect(rec.finish()).resolves.toBe('');
  });

  it('không có API → isAvailable false, finish resolve rỗng', async () => {
    const rec = createSpeechRecognizer();
    expect(rec.isAvailable).toBe(false);
    rec.begin(); // No-op
    expect(FakeSR.latest).toBeNull();
    await expect(rec.finish()).resolves.toBe('');
  });
});
