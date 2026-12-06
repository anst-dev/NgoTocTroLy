/**
 * Port của VoiceRecorderManager.kt — ghi âm Push-to-Talk bằng MediaRecorder,
 * đồng thời phát biên độ thời gian thực (0..1) để vẽ sóng âm.
 */
import type { Store } from '../lib/store';
import type { RecordFailure, RecordedAudio, VoiceRecorder } from '../app/contracts';

export interface MediaTrackLike {
  stop(): void;
}
export interface MediaStreamLike {
  getTracks(): MediaTrackLike[];
}
export interface AnalyserLike {
  fftSize: number;
  getByteTimeDomainData(data: Uint8Array): void;
}
export interface AudioContextLike {
  createMediaStreamSource(stream: MediaStreamLike): { connect(node: AnalyserLike): void };
  createAnalyser(): AnalyserLike;
  close(): Promise<void> | void;
}
export interface MediaRecorderLike {
  start(timeslice?: number): void;
  stop(): void;
  ondataavailable: ((ev: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
}

export interface RecorderEnv {
  getUserMedia(constraints: { audio: { echoCancellation: boolean; noiseSuppression: boolean; autoGainControl: boolean } }): Promise<MediaStreamLike>;
  AudioContext(): AudioContextLike;
  MediaRecorder(stream: MediaStreamLike): MediaRecorderLike;
  isTypeSupported(mime: string): boolean;
  now(): number;
}

// Thứ tự ưu tiên mime (bỏ tham số trước khi lưu) — mp4/AAC cho tương thích iOS, webm/opus cho Android
const MIME_CANDIDATES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
const TICK_MILLIS = 65; // Như vòng lặp delay(65L) của Android

function pickMimeType(env: RecorderEnv): string {
  for (const mime of MIME_CANDIDATES) {
    try {
      if (env.isTypeSupported(mime)) return mime.split(';')[0];
    } catch {
      // Ignored
    }
  }
  return '';
}

/** RMS từ dữ liệu sóng (0..255, tâm 128), khuếch đại + clamp [0.12, 1] để sóng âm luôn mượt như Android. */
function readAmplitude(analyser: AnalyserLike): number {
  const data = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(data);
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = (data[i] - 128) / 128;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / data.length);
  return Math.min(1, Math.max(0.12, rms * 4));
}

function errorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) return String((err as { name: unknown }).name);
  return '';
}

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

/** Env mặc định từ trình duyệt; mọi lời gọi nằm trong try/catch của startRecording nên thiếu API → 'failed'. */
function browserRecorderEnv(): RecorderEnv {
  return {
    getUserMedia: (constraints) => {
      const md = navigator.mediaDevices;
      if (!md) return Promise.reject(new Error('Thiếu mediaDevices'));
      return md.getUserMedia(constraints as MediaStreamConstraints);
    },
    AudioContext: () => new AudioContext() as unknown as AudioContextLike,
    MediaRecorder: (stream: MediaStreamLike) => new MediaRecorder(stream as unknown as MediaStream) as unknown as MediaRecorderLike,
    isTypeSupported: (mime) => MediaRecorder.isTypeSupported(mime),
    now: () => Date.now(),
  };
}

export function createRecorder(env: RecorderEnv = browserRecorderEnv()): VoiceRecorder {
  const e = env;
  const isRecording = primitiveStore(false);
  const amplitude = primitiveStore(0);
  const elapsedMillis = primitiveStore(0);
  let lastFailure: RecordFailure = null;

  let stream: MediaStreamLike | null = null;
  let audioCtx: AudioContextLike | null = null;
  let recorder: MediaRecorderLike | null = null;
  let chunks: Blob[] = [];
  let mime = '';
  let startAt = 0;
  let ampTimer: ReturnType<typeof setInterval> | null = null;

  const teardown = (): void => {
    if (ampTimer !== null) {
      clearInterval(ampTimer);
      ampTimer = null;
    }
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      // Ignored
    }
    try {
      void audioCtx?.close();
    } catch {
      // Ignored
    }
    stream = null;
    audioCtx = null;
    recorder = null;
    chunks = [];
    isRecording.set(false);
    amplitude.set(0);
    elapsedMillis.set(0);
  };

  const startRecording = async (): Promise<boolean> => {
    if (isRecording.get()) return true;
    try {
      const media = await e.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const ctx = e.AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(media).connect(analyser);

      mime = pickMimeType(e);
      const mrec = e.MediaRecorder(media);
      const buf: Blob[] = [];
      mrec.ondataavailable = (ev) => {
        if (ev.data.size > 0) buf.push(ev.data);
      };
      mrec.start(250);

      stream = media;
      audioCtx = ctx;
      recorder = mrec;
      chunks = buf;
      startAt = e.now();
      isRecording.set(true);
      elapsedMillis.set(0);
      lastFailure = null;

      ampTimer = setInterval(() => {
        amplitude.set(readAmplitude(analyser));
        elapsedMillis.set(e.now() - startAt);
      }, TICK_MILLIS);
      return true;
    } catch (err) {
      const name = errorName(err);
      lastFailure = name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'failed';
      return false;
    }
  };

  const stopRecording = async (): Promise<RecordedAudio | null> => {
    const mrec = recorder;
    const buf = chunks;
    if (!isRecording.get() || !mrec) return null;
    const duration = Math.max(100, e.now() - startAt); // coerceAtLeast(100L) như Android
    try {
      await new Promise<void>((resolve) => {
        const done = (): void => {
          mrec.onstop = null;
          clearTimeout(guard);
          resolve();
        };
        const guard = setTimeout(done, 500); // Đề phòng onstop không bắn trên trình duyệt lỗi
        mrec.onstop = done;
        try {
          mrec.stop();
        } catch {
          done(); // Tap quá ngắn → MediaRecorder ném, vẫn kết thúc
        }
      });
    } catch {
      // Ignored
    }
    const blob = new Blob(buf, { type: mime });
    teardown();
    return blob.size > 0 ? { blob, durationMillis: duration, mimeType: mime, sizeBytes: blob.size } : null;
  };

  const cancelRecording = (): void => {
    try {
      recorder?.stop();
    } catch {
      // Ignored
    }
    teardown();
    lastFailure = null;
  };

  return {
    isRecording,
    amplitude,
    elapsedMillis,
    get lastFailure() {
      return lastFailure;
    },
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
