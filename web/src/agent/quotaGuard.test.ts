/**
 * Test quotaGuard — port nguyên vẹn test Kotlin
 * `aiUsageGuard_enforcesInputSizePerMinuteDailyAndRolloverLimits` (FirestoreAndAiContractTest.kt)
 * + kiểm tra bản persist localStorage của createQuotaGuard().
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiQuotaDefaults, createInMemoryQuotaGuard, createQuotaGuard, vietnamDateKey } from './quotaGuard';
import { STORAGE_KEYS } from '../app/contracts';

describe('quotaGuard (AiUsageGuard.kt)', () => {
  it('aiUsageGuard_enforcesInputSizePerMinuteDailyAndRolloverLimits', () => {
    let nowMillis = 1_000_000;
    let dayKey = '2026-12-05';
    const guard = createInMemoryQuotaGuard({
      maxDailyCalls: 30,
      maxCallsPerMinute: 5,
      minIntervalMillis: 2_000,
      maxTextChars: 500,
      maxAudioDurationMillis: 30_000,
      maxAudioBytes: 1_048_576,
      clockMillis: () => nowMillis,
      dayKeyProvider: () => dayKey,
    });

    // 1. Chặn input quá dài / file ghi âm quá 30s hoặc 1 MB (không trừ quota)
    expect(guard.checkAndConsumeText(501).allowed).toBe(false);
    expect(guard.checkAndConsumeAudio(31_000, 10_000).allowed).toBe(false);
    expect(guard.checkAndConsumeAudio(5_000, 1_100_000).allowed).toBe(false);
    expect(guard.remainingDailyQuota()).toBe(30);

    // 2. Chặn spam dưới 2 giây
    expect(guard.checkAndConsumeText(20)).toEqual({ allowed: true });
    nowMillis += 1_000;
    expect(guard.checkAndConsumeText(20).allowed).toBe(false);

    // 3. Chặn quá 5 lượt / 1 phút
    for (let i = 1; i <= 4; i++) {
      nowMillis += 5_000;
      expect(guard.checkAndConsumeText(20)).toEqual({ allowed: true });
    }
    nowMillis += 5_000;
    expect(guard.checkAndConsumeText(20).allowed).toBe(false);
    expect(guard.remainingDailyQuota()).toBe(25);

    // 4. Qua phút mới -> tiêu nốt 25 lượt còn lại -> chạm trần 30 lượt/ngày
    for (let i = 1; i <= 25; i++) {
      nowMillis += 65_000;
      expect(guard.checkAndConsumeText(20)).toEqual({ allowed: true });
    }
    expect(guard.remainingDailyQuota()).toBe(0);
    nowMillis += 65_000;
    expect(guard.checkAndConsumeText(20).allowed).toBe(false);

    // 5. Sang ngày mới -> reset đủ 30 lượt
    dayKey = '2026-12-06';
    expect(guard.remainingDailyQuota()).toBe(30);
    expect(guard.checkAndConsumeText(20)).toEqual({ allowed: true });
  });

  it('trả đúng thông điệp chặn nguyên văn Kotlin', () => {
    let nowMillis = 1_000_000;
    const guard = createInMemoryQuotaGuard({ clockMillis: () => nowMillis, dayKeyProvider: () => '2026-12-05' });
    expect(guard.checkAndConsumeText(501)).toEqual({
      allowed: false,
      reasonVi: 'Câu hỏi dài 501 ký tự (vượt giới hạn bảo vệ 500 ký tự). Hệ thống chuyển sang tra cứu cục bộ.',
    });
    expect(guard.checkAndConsumeAudio(31_000, 10_000)).toEqual({
      allowed: false,
      reasonVi: 'Đoạn ghi âm vượt giới hạn bảo vệ (30s / 1 MB) để tránh tiêu tốn quota.',
    });
    expect(guard.checkAndConsumeText(10)).toEqual({ allowed: true });
    expect(guard.checkAndConsumeText(10)).toEqual({
      allowed: false,
      reasonVi: 'Thao tác quá nhanh — vui lòng đợi 2 giây giữa các lượt hỏi AI.',
    });

    // 6 lượt trong 1 phút → chặn theo phút
    for (let i = 1; i <= 5; i++) {
      nowMillis += 5_000;
      guard.checkAndConsumeText(10);
    }
    expect(guard.checkAndConsumeText(10)).toEqual({
      allowed: false,
      reasonVi: 'Đạt ngưỡng bảo vệ 5 lượt/phút trên thiết bị. Tạm chuyển sang tra cứu cục bộ.',
    });

    // Cạn hạn mức theo ngày
    const daily = createInMemoryQuotaGuard({ maxDailyCalls: 1, clockMillis: () => nowMillis + 65_000, dayKeyProvider: () => '2026-12-05' });
    expect(daily.checkAndConsumeText(10)).toEqual({ allowed: true });
    expect(daily.checkAndConsumeText(10)).toEqual({
      allowed: false,
      reasonVi: 'Đã đạt giới hạn bảo vệ hạn mức $0 (1 lượt AI/ngày trên thiết bị này). Chuyển sang tra cứu gia phả cục bộ.',
    });
  });

  it('giữ nguyên AiQuotaDefaults và chuỗi ngày theo múi giờ Việt Nam', () => {
    expect(AiQuotaDefaults).toEqual({
      MAX_DAILY_CLOUD_CALLS: 30,
      MAX_CALLS_PER_MINUTE: 5,
      MIN_INTERVAL_MILLIS: 2_000,
      MAX_TEXT_CHARS: 500,
      MAX_AUDIO_DURATION_MILLIS: 30_000,
      MAX_AUDIO_BYTES: 1_048_576,
    });
    expect(vietnamDateKey(Date.UTC(2026, 11, 6, 16, 30))).toBe('2026-12-06'); // 23:30 giờ VN
    expect(vietnamDateKey(Date.UTC(2026, 11, 6, 18, 0))).toBe('2026-12-07'); // 01:00 giờ VN hôm sau
  });

  it('createQuotaGuard() persist qua localStorage và reset khi đổi ngày', () => {
    let now = Date.UTC(2026, 11, 6, 16, 30); // 23:30 VN ngày 06/12
    const guard = createQuotaGuard({ clockMillis: () => now });
    expect(guard.checkAndConsumeText(10)).toEqual({ allowed: true });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.quota) ?? 'null')).toEqual({ day: '2026-12-06', count: 1 });

    // Guard mới (tải lại trang) đọc lại số đếm đã lưu
    const reloaded = createQuotaGuard({ clockMillis: () => now });
    expect(reloaded.remainingDailyQuota()).toBe(29);

    // Quá nửa đêm giờ VN (01:00 ngày 07/12) → reset đủ 30 lượt
    now = Date.UTC(2026, 11, 6, 18, 0);
    expect(reloaded.remainingDailyQuota()).toBe(30);
    expect(reloaded.checkAndConsumeText(10)).toEqual({ allowed: true });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.quota) ?? 'null')).toEqual({ day: '2026-12-07', count: 1 });
  });

  it('thiếu localStorage → hành xử như bản in-memory', () => {
    vi.stubGlobal('localStorage', undefined);
    const guard = createQuotaGuard({ clockMillis: () => 1_000_000, dayKeyProvider: () => '2026-12-05' });
    expect(guard.checkAndConsumeText(10)).toEqual({ allowed: true });
    expect(guard.remainingDailyQuota()).toBe(29);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });
});
