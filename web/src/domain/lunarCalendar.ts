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

const pad = (n: number) => String(n).padStart(2, '0');
const todo = (name: string) => new Error(`Chưa triển khai: ${name}`);

/** "%02d/%02d/%04d" */
export const formatSolarVietnamese = (d: SolarDate): string => `${pad(d.day)}/${pad(d.month)}/${String(d.year).padStart(4, '0')}`;

/** "Ngày d tháng m (nhuận) Âm lịch" */
export const formatLunarVietnamese = (d: LunarDate): string =>
  `Ngày ${d.day} tháng ${d.month}${d.isLeapMonth ? ' (nhuận)' : ''} Âm lịch`;

/** Ngày Dương hôm nay theo múi giờ Việt Nam (Asia/Ho_Chi_Minh). */
export function todaySolarVietnam(): SolarDate {
  throw todo('todaySolarVietnam');
}

export function jdFromDate(_dd: number, _mm: number, _yy: number): number {
  throw todo('jdFromDate');
}

export function jdToDate(_jd: number): SolarDate {
  throw todo('jdToDate');
}

export function convertSolar2Lunar(_dd: number, _mm: number, _yy: number, _timeZone = 7): LunarDate {
  throw todo('convertSolar2Lunar');
}

export function convertLunar2Solar(_lunarDay: number, _lunarMonth: number, _lunarYear: number, _isLeapMonth = false, _timeZone = 7): SolarDate {
  throw todo('convertLunar2Solar');
}

/** Ngày Dương gần nhất sắp tới (>= fromDate) của một ngày giỗ Âm lịch. */
export function nextMemorialOccurrence(_lunarDay: number, _lunarMonth: number, _isLeapMonth: boolean, _fromDate = todaySolarVietnam()): MemorialOccurrence {
  throw todo('nextMemorialOccurrence');
}
