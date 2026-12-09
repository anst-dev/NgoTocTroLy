import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecorder, type MediaStreamLike, type RecorderEnv } from './recorder';

let emitData = true;

class FakeTrack {
  stopped = false;
  stop(): void {
    this.stopped = true;
  }
}
class FakeStream {
  tracks = [new FakeTrack()];
  getTracks(): FakeTrack[] {
    return this.tracks;
  }
}
class FakeAnalyser {
  fftSize = 0;
  constructor(public fillValue: number) {}
  getByteTimeDomainData(data: Uint8Array): void {
    data.fill(this.fillValue);
  }
}
class FakeAudioContext {
  closed = false;
  connected: unknown = null;
  constructor(public analyser: FakeAnalyser) {}
  createAnalyser(): FakeAnalyser {
    return this.analyser;
  }
  createMediaStreamSource(_stream: unknown): { connect(node: unknown): void } {
    return {
      connect: (node: unknown) => {
        this.connected = node;
      },
    };
  }
  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }
}
class FakeMediaRecorder {
  static supported: string[] = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];
  static isTypeSupported(mime: string): boolean {
    return FakeMediaRecorder.supported.includes(mime);
  }
  started = false;
  ondataavailable: ((ev: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_stream: unknown) {}
  start(): void {
    this.started = true;
  }
  stop(): void {
    if (emitData) this.ondataavailable?.({ data: new Blob(['voice-data'], { type: 'audio/mp4' }) });
    this.onstop?.();
  }
}

interface Fakes {
  env: RecorderEnv;
  stream: FakeStream;
  ctx: FakeAudioContext;
}

function makeEnv(opts?: { getUserMedia?: () => Promise<unknown>; fillValue?: number }): Fakes {
  let clock = 1000;
  const stream = new FakeStream();
  const ctx = new FakeAudioContext(new FakeAnalyser(opts?.fillValue ?? 136));
  const env: RecorderEnv = {
    getUserMedia: (opts?.getUserMedia as unknown as RecorderEnv['getUserMedia']) ?? (() => Promise.resolve(stream)),
    AudioContext: () => ctx,
    MediaRecorder: (s: MediaStreamLike) => new FakeMediaRecorder(s),
    isTypeSupported: (mime) => FakeMediaRecorder.isTypeSupported(mime),
    now: () => (clock += 250),
  };
  return { env, stream, ctx };
}

describe('createRecorder', () => {
  beforeEach(() => {
    emitData = true;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('từ chối quyền → false + lastFailure denied', async () => {
    const denied = Object.assign(new Error('từ chối'), { name: 'NotAllowedError' });
    const rec = createRecorder(makeEnv({ getUserMedia: () => Promise.reject(denied) }).env);
    await expect(rec.startRecording()).resolves.toBe(false);
    expect(rec.lastFailure).toBe('denied');
    expect(rec.isRecording.get()).toBe(false);
  });

  it('lỗi khác → lastFailure failed', async () => {
    const rec = createRecorder(makeEnv({ getUserMedia: () => Promise.reject(new Error('hỏng mic')) }).env);
    await expect(rec.startRecording()).resolves.toBe(false);
    expect(rec.lastFailure).toBe('failed');
  });

  it('không có mediaDevices (env mặc định) → false + failed', async () => {
    const rec = createRecorder(); // jsdom không có navigator.mediaDevices
    await expect(rec.startRecording()).resolves.toBe(false);
    expect(rec.lastFailure).toBe('failed');
  });

  it('ghi thành công → isRecording, sóng âm, stopRecording trả RecordedAudio và reset store', async () => {
    const fakes = makeEnv();
    const rec = createRecorder(fakes.env);
    const gmu = vi.fn(() => Promise.resolve(fakes.stream));
    fakes.env.getUserMedia = gmu as unknown as RecorderEnv['getUserMedia'];

    await expect(rec.startRecording()).resolves.toBe(true);
    expect(rec.isRecording.get()).toBe(true);
    expect(rec.lastFailure).toBeNull();
    await expect(rec.startRecording()).resolves.toBe(true); // Đang ghi → true, không xin quyền lại
    expect(gmu).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(130); // 2 nhịp interval 65ms
    expect(rec.amplitude.get()).toBeCloseTo(0.25, 5); // (136-128)/128 RMS ×4
    expect(rec.amplitude.get()).toBeGreaterThanOrEqual(0.12);
    expect(rec.elapsedMillis.get()).toBeGreaterThan(0);

    const audio = await rec.stopRecording();
    expect(audio).not.toBeNull();
    expect(audio!.mimeType).toBe('audio/mp4'); // Đã bỏ tham số codecs
    expect(audio!.durationMillis).toBeGreaterThanOrEqual(100);
    expect(audio!.sizeBytes).toBeGreaterThan(0);
    expect(audio!.blob).toBeInstanceOf(Blob);
    expect(rec.isRecording.get()).toBe(false);
    expect(rec.amplitude.get()).toBe(0);
    expect(rec.elapsedMillis.get()).toBe(0);
    expect(fakes.stream.tracks[0].stopped).toBe(true); // Nhả micro
    expect(fakes.ctx.closed).toBe(true); // Đóng AudioContext
  });

  it('phòng yên tĩnh → amplitude kẹp cận dưới 0.12', async () => {
    const rec = createRecorder(makeEnv({ fillValue: 128 }).env);
    await rec.startRecording();
    vi.advanceTimersByTime(65);
    expect(rec.amplitude.get()).toBe(0.12);
    await rec.stopRecording();
  });

  it('cancelRecording reset + stopRecording sau đó → null', async () => {
    const rec = createRecorder(makeEnv().env);
    await rec.startRecording();
    rec.cancelRecording();
    expect(rec.isRecording.get()).toBe(false);
    expect(rec.amplitude.get()).toBe(0);
    expect(rec.elapsedMillis.get()).toBe(0);
    expect(rec.lastFailure).toBeNull();
    await expect(rec.stopRecording()).resolves.toBeNull();
  });

  it('tap quá ngắn (không có dữ liệu) → stopRecording null nhưng vẫn reset store', async () => {
    emitData = false;
    const rec = createRecorder(makeEnv().env);
    await rec.startRecording();
    await expect(rec.stopRecording()).resolves.toBeNull();
    expect(rec.isRecording.get()).toBe(false);
    expect(rec.amplitude.get()).toBe(0);
    expect(rec.elapsedMillis.get()).toBe(0);
  });

  it('đang không ghi → stopRecording null', async () => {
    const rec = createRecorder(makeEnv().env);
    await expect(rec.stopRecording()).resolves.toBeNull();
  });
});
