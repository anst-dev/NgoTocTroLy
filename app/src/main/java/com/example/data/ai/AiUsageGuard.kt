package com.example.data.ai

import android.content.Context
import android.content.SharedPreferences
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

sealed interface UsageCheckResult {
    data object Allowed : UsageCheckResult
    data class Blocked(val reasonVi: String) : UsageCheckResult
}

/**
 * Bộ giới hạn lưu lượng gọi Gemini Cloud phía client nhằm bảo vệ hạn mức $0
 * và ngăn spam/rút cạn quota nếu thiết bị bị lạm dụng.
 */
interface AiUsageLimiter {
    fun checkAndConsumeText(textLength: Int): UsageCheckResult
    fun checkAndConsumeAudio(durationMillis: Long, fileBytes: Long): UsageCheckResult
    fun remainingDailyQuota(): Int
}

object AiQuotaDefaults {
    const val MAX_DAILY_CLOUD_CALLS = 30
    const val MAX_CALLS_PER_MINUTE = 5
    const val MIN_INTERVAL_MILLIS = 2_000L
    const val MAX_TEXT_CHARS = 500
    const val MAX_AUDIO_DURATION_MILLIS = 30_000L
    const val MAX_AUDIO_BYTES = 1_048_576L // 1 MB
}

class InMemoryAiUsageGuard(
    private val maxDailyCalls: Int = AiQuotaDefaults.MAX_DAILY_CLOUD_CALLS,
    private val maxCallsPerMinute: Int = AiQuotaDefaults.MAX_CALLS_PER_MINUTE,
    private val minIntervalMillis: Long = AiQuotaDefaults.MIN_INTERVAL_MILLIS,
    private val maxTextChars: Int = AiQuotaDefaults.MAX_TEXT_CHARS,
    private val maxAudioDurationMillis: Long = AiQuotaDefaults.MAX_AUDIO_DURATION_MILLIS,
    private val maxAudioBytes: Long = AiQuotaDefaults.MAX_AUDIO_BYTES,
    private val clockMillis: () -> Long = { System.currentTimeMillis() },
    private val dayKeyProvider: () -> String = { currentVietnamDateKey(clockMillis()) }
) : AiUsageLimiter {

    private var currentDayKey: String = dayKeyProvider()
    private var dailyCount: Int = 0
    private var lastCallAtMillis: Long = 0L
    private val recentMinuteCalls = ArrayDeque<Long>()

    @Synchronized
    override fun checkAndConsumeText(textLength: Int): UsageCheckResult {
        if (textLength > maxTextChars) {
            return UsageCheckResult.Blocked(
                "Câu hỏi dài $textLength ký tự (vượt giới hạn bảo vệ $maxTextChars ký tự). Hệ thống chuyển sang tra cứu cục bộ."
            )
        }
        return checkAndRecordRateQuota()
    }

    @Synchronized
    override fun checkAndConsumeAudio(durationMillis: Long, fileBytes: Long): UsageCheckResult {
        if (durationMillis > maxAudioDurationMillis || fileBytes > maxAudioBytes) {
            return UsageCheckResult.Blocked(
                "Đoạn ghi âm vượt giới hạn bảo vệ (${maxAudioDurationMillis / 1000}s / 1 MB) để tránh tiêu tốn quota."
            )
        }
        return checkAndRecordRateQuota()
    }

    @Synchronized
    override fun remainingDailyQuota(): Int {
        rolloverDayIfNeeded()
        return (maxDailyCalls - dailyCount).coerceAtLeast(0)
    }

    private fun checkAndRecordRateQuota(): UsageCheckResult {
        rolloverDayIfNeeded()
        val now = clockMillis()

        if (dailyCount >= maxDailyCalls) {
            return UsageCheckResult.Blocked(
                "Đã đạt giới hạn bảo vệ hạn mức $0 ($maxDailyCalls lượt AI/ngày trên thiết bị này). Chuyển sang tra cứu gia phả cục bộ."
            )
        }

        if (lastCallAtMillis > 0L && (now - lastCallAtMillis) < minIntervalMillis) {
            return UsageCheckResult.Blocked(
                "Thao tác quá nhanh — vui lòng đợi ${minIntervalMillis / 1000} giây giữa các lượt hỏi AI."
            )
        }

        val oneMinuteAgo = now - 60_000L
        while (recentMinuteCalls.isNotEmpty() && recentMinuteCalls.first() <= oneMinuteAgo) {
            recentMinuteCalls.removeFirst()
        }
        if (recentMinuteCalls.size >= maxCallsPerMinute) {
            return UsageCheckResult.Blocked(
                "Đạt ngưỡng bảo vệ $maxCallsPerMinute lượt/phút trên thiết bị. Tạm chuyển sang tra cứu cục bộ."
            )
        }

        dailyCount++
        lastCallAtMillis = now
        recentMinuteCalls.addLast(now)
        return UsageCheckResult.Allowed
    }

    private fun rolloverDayIfNeeded() {
        val today = dayKeyProvider()
        if (today != currentDayKey) {
            currentDayKey = today
            dailyCount = 0
            recentMinuteCalls.clear()
        }
    }
}

class SharedPrefsAiUsageGuard(
    context: Context,
    private val maxDailyCalls: Int = AiQuotaDefaults.MAX_DAILY_CLOUD_CALLS,
    private val maxCallsPerMinute: Int = AiQuotaDefaults.MAX_CALLS_PER_MINUTE,
    private val minIntervalMillis: Long = AiQuotaDefaults.MIN_INTERVAL_MILLIS,
    private val maxTextChars: Int = AiQuotaDefaults.MAX_TEXT_CHARS,
    private val maxAudioDurationMillis: Long = AiQuotaDefaults.MAX_AUDIO_DURATION_MILLIS,
    private val maxAudioBytes: Long = AiQuotaDefaults.MAX_AUDIO_BYTES
) : AiUsageLimiter {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("ngotoc_ai_quota_guard", Context.MODE_PRIVATE)
    private val recentMinuteCalls = ArrayDeque<Long>()
    private var lastCallAtMillis: Long = 0L

    @Synchronized
    override fun checkAndConsumeText(textLength: Int): UsageCheckResult {
        if (textLength > maxTextChars) {
            return UsageCheckResult.Blocked(
                "Câu hỏi dài $textLength ký tự (vượt giới hạn bảo vệ $maxTextChars ký tự). Hệ thống chuyển sang tra cứu cục bộ."
            )
        }
        return checkAndRecordRateQuota()
    }

    @Synchronized
    override fun checkAndConsumeAudio(durationMillis: Long, fileBytes: Long): UsageCheckResult {
        if (durationMillis > maxAudioDurationMillis || fileBytes > maxAudioBytes) {
            return UsageCheckResult.Blocked(
                "Đoạn ghi âm vượt giới hạn bảo vệ (${maxAudioDurationMillis / 1000}s / 1 MB) để tránh tiêu tốn quota."
            )
        }
        return checkAndRecordRateQuota()
    }

    @Synchronized
    override fun remainingDailyQuota(): Int {
        val today = currentVietnamDateKey(System.currentTimeMillis())
        val savedDay = prefs.getString(KEY_DAY, null)
        val count = if (savedDay == today) prefs.getInt(KEY_COUNT, 0) else 0
        return (maxDailyCalls - count).coerceAtLeast(0)
    }

    private fun checkAndRecordRateQuota(): UsageCheckResult {
        val now = System.currentTimeMillis()
        val today = currentVietnamDateKey(now)
        val savedDay = prefs.getString(KEY_DAY, null)
        val currentCount = if (savedDay == today) prefs.getInt(KEY_COUNT, 0) else 0

        if (currentCount >= maxDailyCalls) {
            return UsageCheckResult.Blocked(
                "Đã đạt giới hạn bảo vệ hạn mức $0 ($maxDailyCalls lượt AI/ngày trên thiết bị này). Chuyển sang tra cứu gia phả cục bộ."
            )
        }

        if (lastCallAtMillis > 0L && (now - lastCallAtMillis) < minIntervalMillis) {
            return UsageCheckResult.Blocked(
                "Thao tác quá nhanh — vui lòng đợi ${minIntervalMillis / 1000} giây giữa các lượt hỏi AI."
            )
        }

        val oneMinuteAgo = now - 60_000L
        while (recentMinuteCalls.isNotEmpty() && recentMinuteCalls.first() <= oneMinuteAgo) {
            recentMinuteCalls.removeFirst()
        }
        if (recentMinuteCalls.size >= maxCallsPerMinute) {
            return UsageCheckResult.Blocked(
                "Đạt ngưỡng bảo vệ $maxCallsPerMinute lượt/phút trên thiết bị. Tạm chuyển sang tra cứu cục bộ."
            )
        }

        prefs.edit()
            .putString(KEY_DAY, today)
            .putInt(KEY_COUNT, currentCount + 1)
            .apply()
        lastCallAtMillis = now
        recentMinuteCalls.addLast(now)
        return UsageCheckResult.Allowed
    }

    companion object {
        private const val KEY_DAY = "quota_day"
        private const val KEY_COUNT = "quota_count"
    }
}

private fun currentVietnamDateKey(nowMillis: Long): String {
    val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    return fmt.format(Date(nowMillis))
}
