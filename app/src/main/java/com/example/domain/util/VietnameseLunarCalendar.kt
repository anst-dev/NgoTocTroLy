package com.example.domain.util

import java.util.Calendar
import java.util.TimeZone
import kotlin.math.PI
import kotlin.math.floor
import kotlin.math.sin

data class SolarDate(
    val day: Int,
    val month: Int,
    val year: Int
) {
    fun formatVietnamese(): String = "%02d/%02d/%04d".format(day, month, year)
}

data class LunarDate(
    val day: Int,
    val month: Int,
    val year: Int,
    val isLeapMonth: Boolean
) {
    fun formatVietnamese(): String {
        val leapSuffix = if (isLeapMonth) " (nhuận)" else ""
        return "Ngày $day tháng $month$leapSuffix Âm lịch"
    }
}

data class MemorialOccurrence(
    val solarDate: SolarDate,
    val daysRemaining: Int
)

/**
 * Thuật toán quy đổi Lịch Âm–Dương Việt Nam (múi giờ UTC+7, kinh tuyến Hà Nội)
 * dựa theo thuật toán thiên văn Hồ Ngọc Đức / Jean Meeus.
 * Luôn tính động ngày Dương năm hiện tại hoặc năm kế tiếp từ (lunar_day, lunar_month, is_leap_month).
 */
object VietnameseLunarCalendar {
    private const val VIETNAM_TZ = 7.0

    fun todaySolarVietnam(): SolarDate {
        val cal = Calendar.getInstance(TimeZone.getTimeZone("Asia/Ho_Chi_Minh"))
        return SolarDate(
            day = cal.get(Calendar.DAY_OF_MONTH),
            month = cal.get(Calendar.MONTH) + 1,
            year = cal.get(Calendar.YEAR)
        )
    }

    fun jdFromDate(dd: Int, mm: Int, yy: Int): Int {
        val a = (14 - mm) / 12
        val y = yy + 4800 - a
        val m = mm + 12 * a - 3
        var jd = dd + (153 * m + 2) / 5 + 365 * y + y / 4 - y / 100 + y / 400 - 32045
        if (jd < 2299161) {
            jd = dd + (153 * m + 2) / 5 + 365 * y + y / 4 - 32083
        }
        return jd
    }

    fun jdToDate(jd: Int): SolarDate {
        val a: Int
        val b: Int
        val c: Int
        if (jd > 2299160) {
            a = jd + 32044
            b = (4 * a + 3) / 146097
            c = a - (b * 146097) / 4
        } else {
            b = 0
            c = jd + 32082
        }
        val d = (4 * c + 3) / 1461
        val e = c - (1461 * d) / 4
        val m = (5 * e + 2) / 153
        val day = e - (153 * m + 2) / 5 + 1
        val month = m + 3 - 12 * (m / 10)
        val year = b * 100 + d - 4800 + m / 10
        return SolarDate(day, month, year)
    }

    private fun newMoon(k: Int): Double {
        val t = k / 1236.85
        val t2 = t * t
        val t3 = t2 * t
        val dr = PI / 180.0
        var jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3
        jd1 += 0.00033 * sin((166.56 + 132.87 * t - 0.009173 * t2) * dr)
        val m = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3
        val mpr = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3
        val f = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3
        var c1 = (0.1734 - 0.000393 * t) * sin(m * dr) + 0.0021 * sin(2 * dr * m)
        c1 = c1 - 0.4068 * sin(mpr * dr) + 0.0161 * sin(dr * 2 * mpr)
        c1 -= 0.0004 * sin(dr * 3 * mpr)
        c1 = c1 + 0.0104 * sin(dr * 2 * f) - 0.0051 * sin(dr * (m + mpr))
        c1 = c1 - 0.0074 * sin(dr * (m - mpr)) + 0.0004 * sin(dr * (2 * f + m))
        c1 = c1 - 0.0004 * sin(dr * (2 * f - m)) - 0.0006 * sin(dr * (2 * f + mpr))
        c1 = c1 + 0.0010 * sin(dr * (2 * f - mpr)) + 0.0005 * sin(dr * (2 * mpr + m))
        val deltaT = if (t < -11.0) {
            0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3
        } else {
            -0.000278 + 0.000265 * t + 0.000262 * t2
        }
        return jd1 + c1 - deltaT
    }

    private fun getNewMoonDay(k: Int, timeZone: Double = VIETNAM_TZ): Int {
        return floor(newMoon(k) + 0.5 + timeZone / 24.0).toInt()
    }

    private fun sunLongitude(jdn: Double): Double {
        val t = (jdn - 2451545.0) / 36525.0
        val t2 = t * t
        val dr = PI / 180.0
        val m = 357.52910 + 35999.05030 * t - 0.0001559 * t2 - 0.00000048 * t * t2
        val l0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2
        var dl = (1.914600 - 0.004817 * t - 0.000014 * t2) * sin(dr * m)
        dl += (0.019993 - 0.000101 * t) * sin(dr * 2 * m) + 0.000290 * sin(dr * 3 * m)
        var l = l0 + dl
        l *= dr
        l -= PI * 2 * floor(l / (PI * 2))
        return l
    }

    private fun getSunLongitude(dayNumber: Int, timeZone: Double = VIETNAM_TZ): Int {
        return floor(sunLongitude(dayNumber - 0.5 - timeZone / 24.0) / PI * 6.0).toInt()
    }

    private fun getLunarMonth11(yy: Int, timeZone: Double = VIETNAM_TZ): Int {
        val off = jdFromDate(31, 12, yy) - 2415021
        val k = floor(off / 29.530588853).toInt()
        var nm = getNewMoonDay(k, timeZone)
        val sunLong = getSunLongitude(nm, timeZone)
        if (sunLong >= 9) {
            nm = getNewMoonDay(k - 1, timeZone)
        }
        return nm
    }

    private fun getLeapMonthOffset(a11: Int, timeZone: Double = VIETNAM_TZ): Int {
        val k = floor((a11 - 2415021.076998695) / 29.530588853 + 0.5).toInt()
        var last: Int
        var i = 1
        var arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone)
        do {
            last = arc
            i++
            arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone)
        } while (arc != last && i < 14)
        return i - 1
    }

    fun convertSolar2Lunar(
        dd: Int,
        mm: Int,
        yy: Int,
        timeZone: Double = VIETNAM_TZ
    ): LunarDate {
        val dayNumber = jdFromDate(dd, mm, yy)
        val k = floor((dayNumber - 2415021.076998695) / 29.530588853).toInt()
        var monthStart = getNewMoonDay(k + 1, timeZone)
        if (monthStart > dayNumber) {
            monthStart = getNewMoonDay(k, timeZone)
        }
        var a11 = getLunarMonth11(yy, timeZone)
        var b11 = a11
        val lunarYear: Int
        if (a11 >= monthStart) {
            lunarYear = yy
            a11 = getLunarMonth11(yy - 1, timeZone)
        } else {
            lunarYear = yy + 1
            b11 = getLunarMonth11(yy + 1, timeZone)
        }
        val lunarDay = dayNumber - monthStart + 1
        val diff = floor((monthStart - a11) / 29.0).toInt()
        var lunarLeap = false
        var lunarMonth = diff + 11
        if (b11 - a11 > 365) {
            val leapMonthDiff = getLeapMonthOffset(a11, timeZone)
            if (diff >= leapMonthDiff) {
                lunarMonth = diff + 10
                if (diff == leapMonthDiff) {
                    lunarLeap = true
                }
            }
        }
        if (lunarMonth > 12) {
            lunarMonth -= 12
        }
        val resolvedYear = if (lunarMonth >= 11 && diff < 4) lunarYear - 1 else lunarYear
        return LunarDate(lunarDay, lunarMonth, resolvedYear, lunarLeap)
    }

    fun convertLunar2Solar(
        lunarDay: Int,
        lunarMonth: Int,
        lunarYear: Int,
        isLeapMonth: Boolean = false,
        timeZone: Double = VIETNAM_TZ
    ): SolarDate {
        val a11: Int
        val b11: Int
        if (lunarMonth < 11) {
            a11 = getLunarMonth11(lunarYear - 1, timeZone)
            b11 = getLunarMonth11(lunarYear, timeZone)
        } else {
            a11 = getLunarMonth11(lunarYear, timeZone)
            b11 = getLunarMonth11(lunarYear + 1, timeZone)
        }
        val k = floor(0.5 + (a11 - 2415021.076998695) / 29.530588853).toInt()
        var off = lunarMonth - 11
        if (off < 0) {
            off += 12
        }
        if (b11 - a11 > 365) {
            val leapOff = getLeapMonthOffset(a11, timeZone)
            var leapMonth = leapOff - 2
            if (leapMonth < 0) {
                leapMonth += 12
            }
            val effectiveLeap = isLeapMonth && (lunarMonth == leapMonth)
            if (effectiveLeap || off >= leapOff) {
                off += 1
            }
        }
        val monthStart = getNewMoonDay(k + off, timeZone)
        return jdToDate(monthStart + lunarDay - 1)
    }

    /**
     * Tính ngày Dương gần nhất sắp tới cho một ngày giỗ Âm lịch kể từ `fromDate`.
     */
    fun nextMemorialOccurrence(
        lunarDay: Int,
        lunarMonth: Int,
        isLeapMonth: Boolean,
        fromDate: SolarDate = todaySolarVietnam()
    ): MemorialOccurrence {
        val todayJd = jdFromDate(fromDate.day, fromDate.month, fromDate.year)
        val currentLunar = convertSolar2Lunar(fromDate.day, fromDate.month, fromDate.year)

        // Kiểm tra năm Âm lịch trước, hiện tại và kế tiếp để luôn bắt chính xác ngày gần nhất >= hôm nay
        val candidates = listOf(currentLunar.year - 1, currentLunar.year, currentLunar.year + 1)
            .map { lunarYear ->
                val solar = convertLunar2Solar(lunarDay, lunarMonth, lunarYear, isLeapMonth)
                val solarJd = jdFromDate(solar.day, solar.month, solar.year)
                MemorialOccurrence(solarDate = solar, daysRemaining = solarJd - todayJd)
            }
            .filter { it.daysRemaining >= 0 }
            .sortedBy { it.daysRemaining }

        return candidates.firstOrNull() ?: run {
            val fallbackSolar = convertLunar2Solar(lunarDay, lunarMonth, currentLunar.year + 1, false)
            val fallbackJd = jdFromDate(fallbackSolar.day, fallbackSolar.month, fallbackSolar.year)
            MemorialOccurrence(fallbackSolar, (fallbackJd - todayJd).coerceAtLeast(0))
        }
    }
}
