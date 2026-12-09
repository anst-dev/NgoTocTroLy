/**
 * Bộ giới hạn lưu lượng gọi Gemini Cloud phía client nhằm bảo vệ hạn mức $0
 * và ngăn spam/rút cạn quota — port của data/ai/AiUsageGuard.kt.
 * Bản persist dùng localStorage (thay cho SharedPreferences); thiếu localStorage thì hành xử như bản in-memory.
 */
import { STORAGE_KEYS } from '../app/contracts';
import type { AiUsageLimiter, UsageCheckResult } from '../app/contracts';

/** Hằng số hạn mức — giữ nguyên AiQuotaDefaults của Kotlin. */
export const AiQuotaDefaults = {
  MAX_DAILY_CLOUD_CALLS: 30,
  MAX_CALLS_PER_MINUTE: 5,
  MIN_INTERVAL_MILLIS: 2_000,
  MAX_TEXT_CHARS: 500,
  MAX_AUDIO_DURATION_MILLIS: 30_000,
  MAX_AUDIO_BYTES: 1_048_576, // 1 MB
} as const;

export interface QuotaGuardOptions {
  maxDailyCalls: number;
  maxCallsPerMinute: number;
  minIntervalMillis: number;
  maxTextChars: number;
  maxAudioDurationMillis: number;
  maxAudioBytes: number;
  clockMillis: () => number;
  dayKeyProvider: () => string;
}

/** Chuỗi ngày yyyy-MM-dd theo múi giờ Việt Nam (cùng cách platform đã dùng: Intl 'en-CA' + Asia/Ho_Chi_Minh). */
export function vietnamDateKey(nowMillis: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(nowMillis));
}

const resolveOptions = (opts?: Partial<QuotaGuardOptions>): QuotaGuardOptions => {
  const resolved: QuotaGuardOptions = {
    maxDailyCalls: opts?.maxDailyCalls ?? AiQuotaDefaults.MAX_DAILY_CLOUD_CALLS,
    maxCallsPerMinute: opts?.maxCallsPerMinute ?? AiQuotaDefaults.MAX_CALLS_PER_MINUTE,
    minIntervalMillis: opts?.minIntervalMillis ?? AiQuotaDefaults.MIN_INTERVAL_MILLIS,
    maxTextChars: opts?.maxTextChars ?? AiQuotaDefaults.MAX_TEXT_CHARS,
    maxAudioDurationMillis: opts?.maxAudioDurationMillis ?? AiQuotaDefaults.MAX_AUDIO_DURATION_MILLIS,
    maxAudioBytes: opts?.maxAudioBytes ?? AiQuotaDefaults.MAX_AUDIO_BYTES,
    clockMillis: opts?.clockMillis ?? (() => Date.now()),
    dayKeyProvider: () => '',
  };
  // Mặc định ngày VN suy từ chính đồng hồ đã inject (giống currentVietnamDateKey(clockMillis()) của Kotlin)
  resolved.dayKeyProvider = opts?.dayKeyProvider ?? (() => vietnamDateKey(resolved.clockMillis()));
  return resolved;
};

/**
 * Lõi chung 2 bản triển khai: kiểm tra kích thước đầu vào + rate/quota theo ngày.
 * `loadCount`/`saveCount` quyết định bộ đếm ngày nằm ở bộ nhớ hay localStorage.
 */
function createLimiter(
  o: QuotaGuardOptions,
  loadCount: (today: string) => number,
  saveCount: (today: string, count: number) => void,
  clearMinuteWindowOnDayChange: boolean,
): AiUsageLimiter {
  const recentMinuteCalls: number[] = [];
  let lastCallAtMillis = 0;
  let seenDay: string | null = null;

  const blocked = (reasonVi: string): UsageCheckResult => ({ allowed: false, reasonVi });

  const loadWithRollover = (today: string): number => {
    if (seenDay !== null && today !== seenDay && clearMinuteWindowOnDayChange) {
      recentMinuteCalls.length = 0;
    }
    seenDay = today;
    return loadCount(today);
  };

  const checkAndRecordRateQuota = (): UsageCheckResult => {
    const now = o.clockMillis();
    const today = o.dayKeyProvider();
    const currentCount = loadWithRollover(today);

    if (currentCount >= o.maxDailyCalls) {
      return blocked(`Đã đạt giới hạn bảo vệ hạn mức $0 (${o.maxDailyCalls} lượt AI/ngày trên thiết bị này). Chuyển sang tra cứu gia phả cục bộ.`);
    }
    if (lastCallAtMillis > 0 && now - lastCallAtMillis < o.minIntervalMillis) {
      return blocked(`Thao tác quá nhanh — vui lòng đợi ${o.minIntervalMillis / 1000} giây giữa các lượt hỏi AI.`);
    }
    const oneMinuteAgo = now - 60_000;
    while (recentMinuteCalls.length > 0 && recentMinuteCalls[0] <= oneMinuteAgo) {
      recentMinuteCalls.shift();
    }
    if (recentMinuteCalls.length >= o.maxCallsPerMinute) {
      return blocked(`Đạt ngưỡng bảo vệ ${o.maxCallsPerMinute} lượt/phút trên thiết bị. Tạm chuyển sang tra cứu cục bộ.`);
    }
    saveCount(today, currentCount + 1);
    lastCallAtMillis = now;
    recentMinuteCalls.push(now);
    return { allowed: true };
  };

  return {
    checkAndConsumeText(textLength) {
      if (textLength > o.maxTextChars) {
        return blocked(`Câu hỏi dài ${textLength} ký tự (vượt giới hạn bảo vệ ${o.maxTextChars} ký tự). Hệ thống chuyển sang tra cứu cục bộ.`);
      }
      return checkAndRecordRateQuota();
    },
    checkAndConsumeAudio(durationMillis, fileBytes) {
      if (durationMillis > o.maxAudioDurationMillis || fileBytes > o.maxAudioBytes) {
        return blocked(`Đoạn ghi âm vượt giới hạn bảo vệ (${o.maxAudioDurationMillis / 1000}s / 1 MB) để tránh tiêu tốn quota.`);
      }
      return checkAndRecordRateQuota();
    },
    remainingDailyQuota() {
      return Math.max(0, o.maxDailyCalls - loadWithRollover(o.dayKeyProvider()));
    },
  };
}

/** Port của InMemoryAiUsageGuard — clockMillis/dayKeyProvider inject được để test. */
export function createInMemoryQuotaGuard(opts?: Partial<QuotaGuardOptions>): AiUsageLimiter {
  const o = resolveOptions(opts);
  let currentDayKey = '';
  let dailyCount = 0;
  return createLimiter(
    o,
    (today) => {
      // rolloverDayIfNeeded: qua ngày mới thì reset bộ đếm ngày
      if (today !== currentDayKey) {
        currentDayKey = today;
        dailyCount = 0;
      }
      return dailyCount;
    },
    (_today, count) => {
      dailyCount = count;
    },
    true,
  );
}

/** Port của SharedPrefsAiUsageGuard — persist qua localStorage dưới khóa STORAGE_KEYS.quota (JSON { day, count }). */
export function createQuotaGuard(opts?: Partial<QuotaGuardOptions>): AiUsageLimiter {
  const storage = typeof localStorage === 'undefined' ? null : localStorage;
  if (!storage) return createInMemoryQuotaGuard(opts);
  const o = resolveOptions(opts);
  return createLimiter(
    o,
    (today) => {
      try {
        const raw = storage.getItem(STORAGE_KEYS.quota);
        if (raw === null) return 0;
        const saved = JSON.parse(raw) as { day: string; count: number };
        return saved.day === today ? saved.count : 0;
      } catch {
        return 0;
      }
    },
    (today, count) => {
      try {
        storage.setItem(STORAGE_KEYS.quota, JSON.stringify({ day: today, count }));
      } catch {
        // localStorage đầy hoặc chế độ riêng tư — bỏ qua, vẫn hoạt động trong phiên
      }
    },
    false,
  );
}
