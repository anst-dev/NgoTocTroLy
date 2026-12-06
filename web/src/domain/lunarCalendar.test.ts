import { describe, it, expect, vi } from 'vitest';
import {
  convertLunar2Solar,
  convertSolar2Lunar,
  formatLunarVietnamese,
  formatSolarVietnamese,
  jdFromDate,
  jdToDate,
  nextMemorialOccurrence,
  todaySolarVietnam,
} from './lunarCalendar';

describe('lunarCalendar', () => {
  it('năm nhuận 2025 và round-trip Âm → Dương → Âm (port test 02 Kotlin)', () => {
    // Năm 2025 có tháng 6 nhuận tại Việt Nam; kiểm tra quy đổi 15/6 nhuận 2025 ÂL -> Dương -> ÂL
    const solarLeap = convertLunar2Solar(15, 6, 2025, true);
    const backToLunar = convertSolar2Lunar(solarLeap.day, solarLeap.month, solarLeap.year);
    expect(backToLunar.day).toBe(15);
    expect(backToLunar.month).toBe(6);
    expect(backToLunar.year).toBe(2025);
    expect(backToLunar.isLeapMonth).toBe(true);

    // Tháng thường sau tháng nhuận 2025 (tháng 8 ÂL) khi truyền isLeapMonth=true (không có 8 nhuận)
    const solarMonth8Fallback = convertLunar2Solar(15, 8, 2025, true);
    const solarMonth8Normal = convertLunar2Solar(15, 8, 2025, false);
    expect(solarMonth8Fallback).toEqual(solarMonth8Normal);
    const midAutumnCheck = convertSolar2Lunar(solarMonth8Normal.day, solarMonth8Normal.month, solarMonth8Normal.year);
    expect(midAutumnCheck.day).toBe(15);
    expect(midAutumnCheck.month).toBe(8);
    expect(midAutumnCheck.isLeapMonth).toBe(false);
  });

  it('Mùng 1 Tết các năm và Trung thu 2026 đúng ngày Dương biết trước', () => {
    expect(convertLunar2Solar(1, 1, 2024, false)).toEqual({ day: 10, month: 2, year: 2024 });
    expect(convertLunar2Solar(1, 1, 2025, false)).toEqual({ day: 29, month: 1, year: 2025 });
    expect(convertLunar2Solar(1, 1, 2026, false)).toEqual({ day: 17, month: 2, year: 2026 });
    expect(convertLunar2Solar(1, 1, 2027, false)).toEqual({ day: 6, month: 2, year: 2027 });
    expect(convertLunar2Solar(1, 1, 2028, false)).toEqual({ day: 26, month: 1, year: 2028 });
    expect(convertLunar2Solar(15, 8, 2026, false)).toEqual({ day: 25, month: 9, year: 2026 });
  });

  it('round-trip chính xác từng ngày Dương 01/01/2023 – 31/12/2030', () => {
    const startJd = jdFromDate(1, 1, 2023);
    const endJd = jdFromDate(31, 12, 2030);
    const wrongDates: string[] = [];
    for (let jd = startJd; jd <= endJd; jd++) {
      const solar = jdToDate(jd);
      const lunar = convertSolar2Lunar(solar.day, solar.month, solar.year);
      const back = convertLunar2Solar(lunar.day, lunar.month, lunar.year, lunar.isLeapMonth);
      if (back.day !== solar.day || back.month !== solar.month || back.year !== solar.year) {
        wrongDates.push(
          `${solar.day}/${solar.month}/${solar.year} → ÂL ${lunar.day}/${lunar.month}${lunar.isLeapMonth ? ' nhuận' : ''}/${lunar.year} → Dương ${back.day}/${back.month}/${back.year}`,
        );
      }
    }
    expect(wrongDates).toEqual([]);
  });

  it('nextMemorialOccurrence bắt ngày giỗ gần nhất >= hôm nay', () => {
    expect(nextMemorialOccurrence(1, 1, false, { day: 6, month: 12, year: 2026 })).toEqual({
      solarDate: { day: 6, month: 2, year: 2027 },
      daysRemaining: 62,
    });
    // Ngày 07/02/2027 đã qua mùng 1 Tết 2027 → lùi sang 26/01/2028
    expect(nextMemorialOccurrence(1, 1, false, { day: 7, month: 2, year: 2027 })).toEqual({
      solarDate: { day: 26, month: 1, year: 2028 },
      daysRemaining: jdFromDate(26, 1, 2028) - jdFromDate(7, 2, 2027),
    });
    // Trùng đúng ngày giỗ → còn 0 ngày
    expect(nextMemorialOccurrence(1, 1, false, { day: 6, month: 2, year: 2027 }).daysRemaining).toBe(0);
  });

  it('todaySolarVietnam quy về ngày Việt Nam khi đặt giờ giả lập', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-06T23:30:00Z')); // 06:30 sáng 07/12 giờ Việt Nam
      expect(todaySolarVietnam()).toEqual({ day: 7, month: 12, year: 2026 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('định dạng ngày Dương và Âm lịch tiếng Việt', () => {
    expect(formatSolarVietnamese({ day: 3, month: 2, year: 2027 })).toBe('03/02/2027');
    expect(formatLunarVietnamese({ day: 15, month: 6, year: 2025, isLeapMonth: true })).toBe(
      'Ngày 15 tháng 6 (nhuận) Âm lịch',
    );
  });
});
