/**
 * Thuật toán quy đổi Lịch Âm–Dương Việt Nam (múi giờ UTC+7) — port của domain/util/VietnameseLunarCalendar.kt.
 * Luôn tính động ngày Dương năm hiện tại hoặc năm kế tiếp từ (lunar_day, lunar_month, is_leap_month).
 */
export interface SolarDate {
  day: number;
  month: number;
  year: number;
}

export interface LunarDate {
  day: number;
  month: number;
  year: number;
  isLeapMonth: boolean;
}

export interface MemorialOccurrence {
  solarDate: SolarDate;
  daysRemaining: number;
}

const VIETNAM_TZ = 7.0;
const pad = (n: number) => String(n).padStart(2, '0');
/** Chia nguyên kiểu Kotlin (cắt về 0). */
const idiv = (a: number, b: number) => Math.trunc(a / b);

/** "%02d/%02d/%04d" */
export const formatSolarVietnamese = (d: SolarDate): string => `${pad(d.day)}/${pad(d.month)}/${String(d.year).padStart(4, '0')}`;

/** "Ngày d tháng m (nhuận) Âm lịch" */
export const formatLunarVietnamese = (d: LunarDate): string =>
  `Ngày ${d.day} tháng ${d.month}${d.isLeapMonth ? ' (nhuận)' : ''} Âm lịch`;

/** Ngày Dương hôm nay theo múi giờ Việt Nam (Asia/Ho_Chi_Minh). */
export function todaySolarVietnam(): SolarDate {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [year, month, day] = iso.split('-').map(Number);
  return { day, month, year };
}

export function jdFromDate(dd: number, mm: number, yy: number): number {
  const a = idiv(14 - mm, 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + idiv(153 * m + 2, 5) + 365 * y + idiv(y, 4) - idiv(y, 100) + idiv(y, 400) - 32045;
  if (jd < 2299161) {
    jd = dd + idiv(153 * m + 2, 5) + 365 * y + idiv(y, 4) - 32083;
  }
  return jd;
}

export function jdToDate(jd: number): SolarDate {
  let a: number;
  let b: number;
  let c: number;
  if (jd > 2299160) {
    a = jd + 32044;
    b = idiv(4 * a + 3, 146097);
    c = a - idiv(b * 146097, 4);
  } else {
    a = 0;
    b = 0;
    c = jd + 32082;
  }
  const d = idiv(4 * c + 3, 1461);
  const e = c - idiv(1461 * d, 4);
  const m = idiv(5 * e + 2, 153);
  const day = e - idiv(153 * m + 2, 5) + 1;
  const month = m + 3 - 12 * idiv(m, 10);
  const year = b * 100 + d - 4800 + idiv(m, 10);
  return { day, month, year };
}

/** Số ngày Tritongani (sóc trăng mới) thứ k — thiên văn Hồ Ngọc Đức / Jean Meeus. */
function newMoon(k: number): number {
  const t = k / 1236.85;
  const t2 = t * t;
  const t3 = t2 * t;
  const dr = Math.PI / 180.0;
  let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3;
  jd1 += 0.00033 * Math.sin((166.56 + 132.87 * t - 0.009173 * t2) * dr);
  const m = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
  const mpr = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
  const f = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;
  let c1 = (0.1734 - 0.000393 * t) * Math.sin(m * dr) + 0.0021 * Math.sin(2 * dr * m);
  c1 = c1 - 0.4068 * Math.sin(mpr * dr) + 0.0161 * Math.sin(dr * 2 * mpr);
  c1 -= 0.0004 * Math.sin(dr * 3 * mpr);
  c1 = c1 + 0.0104 * Math.sin(dr * 2 * f) - 0.0051 * Math.sin(dr * (m + mpr));
  c1 = c1 - 0.0074 * Math.sin(dr * (m - mpr)) + 0.0004 * Math.sin(dr * (2 * f + m));
  c1 = c1 - 0.0004 * Math.sin(dr * (2 * f - m)) - 0.0006 * Math.sin(dr * (2 * f + mpr));
  c1 = c1 + 0.001 * Math.sin(dr * (2 * f - mpr)) + 0.0005 * Math.sin(dr * (2 * mpr + m));
  const deltaT = t < -11.0
    ? 0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3
    : -0.000278 + 0.000265 * t + 0.000262 * t2;
  return jd1 + c1 - deltaT;
}

function getNewMoonDay(k: number, timeZone: number = VIETNAM_TZ): number {
  return Math.floor(newMoon(k) + 0.5 + timeZone / 24.0);
}

function sunLongitude(jdn: number): number {
  const t = (jdn - 2451545.0) / 36525.0;
  const t2 = t * t;
  const dr = Math.PI / 180.0;
  const m = 357.5291 + 35999.0503 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
  const l0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
  let dl = (1.9146 - 0.004817 * t - 0.000014 * t2) * Math.sin(dr * m);
  dl += (0.019993 - 0.000101 * t) * Math.sin(dr * 2 * m) + 0.00029 * Math.sin(dr * 3 * m);
  let l = l0 + dl;
  l *= dr;
  l -= Math.PI * 2 * Math.floor(l / (Math.PI * 2));
  return l;
}

function getSunLongitude(dayNumber: number, timeZone: number = VIETNAM_TZ): number {
  return Math.floor((sunLongitude(dayNumber - 0.5 - timeZone / 24.0) / Math.PI) * 6.0);
}

function getLunarMonth11(yy: number, timeZone: number = VIETNAM_TZ): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  const sunLong = getSunLongitude(nm, timeZone);
  if (sunLong >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

function getLeapMonthOffset(a11: number, timeZone: number = VIETNAM_TZ): number {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last: number;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

export function convertSolar2Lunar(dd: number, mm: number, yy: number, timeZone = 7): LunarDate {
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, timeZone);
  }
  let a11 = getLunarMonth11(yy, timeZone);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, timeZone);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29.0);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) {
        lunarLeap = true;
      }
    }
  }
  if (lunarMonth > 12) {
    lunarMonth -= 12;
  }
  const resolvedYear = lunarMonth >= 11 && diff < 4 ? lunarYear - 1 : lunarYear;
  return { day: lunarDay, month: lunarMonth, year: resolvedYear, isLeapMonth: lunarLeap };
}

export function convertLunar2Solar(lunarDay: number, lunarMonth: number, lunarYear: number, isLeapMonth = false, timeZone = 7): SolarDate {
  let a11: number;
  let b11: number;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, timeZone);
    b11 = getLunarMonth11(lunarYear, timeZone);
  } else {
    a11 = getLunarMonth11(lunarYear, timeZone);
    b11 = getLunarMonth11(lunarYear + 1, timeZone);
  }
  const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) {
    off += 12;
  }
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, timeZone);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) {
      leapMonth += 12;
    }
    const effectiveLeap = isLeapMonth && lunarMonth === leapMonth;
    if (effectiveLeap || off >= leapOff) {
      off += 1;
    }
  }
  const monthStart = getNewMoonDay(k + off, timeZone);
  return jdToDate(monthStart + lunarDay - 1);
}

/** Tính ngày Dương gần nhất sắp tới cho một ngày giỗ Âm lịch kể từ `fromDate`. */
export function nextMemorialOccurrence(lunarDay: number, lunarMonth: number, isLeapMonth: boolean, fromDate = todaySolarVietnam()): MemorialOccurrence {
  const todayJd = jdFromDate(fromDate.day, fromDate.month, fromDate.year);
  const currentLunar = convertSolar2Lunar(fromDate.day, fromDate.month, fromDate.year);

  // Kiểm tra năm Âm lịch trước, hiện tại và kế tiếp để luôn bắt chính xác ngày gần nhất >= hôm nay
  const candidates = [currentLunar.year - 1, currentLunar.year, currentLunar.year + 1]
    .map((lunarYear) => {
      const solar = convertLunar2Solar(lunarDay, lunarMonth, lunarYear, isLeapMonth);
      const solarJd = jdFromDate(solar.day, solar.month, solar.year);
      return { solarDate: solar, daysRemaining: solarJd - todayJd };
    })
    .filter((occurrence) => occurrence.daysRemaining >= 0)
    .sort((a, b) => a.daysRemaining - b.daysRemaining);

  if (candidates.length > 0) {
    return candidates[0];
  }
  const fallbackSolar = convertLunar2Solar(lunarDay, lunarMonth, currentLunar.year + 1, false);
  const fallbackJd = jdFromDate(fallbackSolar.day, fallbackSolar.month, fallbackSolar.year);
  return { solarDate: fallbackSolar, daysRemaining: Math.max(fallbackJd - todayJd, 0) };
}
