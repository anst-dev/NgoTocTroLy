/**
 * Test kịch bản phỏng vấn hội thoại từng bước: 6 bước đúng thứ tự, mỗi câu trả lời
 * chỉ điền đúng trường của bước đó (reuse parseTranscriptToDraft), bỏ qua ("không có"),
 * còn sống/ngày giỗ, xác nhận TTS.
 */
import { describe, expect, it } from 'vitest';
import {
  applyAnswerToDraft,
  confirmationVi,
  INTERVIEW_DONE_LINE,
  INTERVIEW_STEPS,
  STEP_LABEL,
} from './interview';
import { initialMembers } from '../../domain/seed';

const members = initialMembers();
const stepByField = (field: string) => INTERVIEW_STEPS.find((s) => s.field === field)!;

describe('INTERVIEW_STEPS', () => {
  it('đúng 6 bước: Họ tên → Đời thứ → Quan hệ → Điện thoại → Nơi ở → Ngày giỗ, câu hỏi kính ngữ', () => {
    expect(INTERVIEW_STEPS.map((s) => s.field)).toEqual([
      'fullName',
      'generation',
      'relation',
      'phone',
      'location',
      'memorial',
    ]);
    expect(INTERVIEW_STEPS.every((s) => s.questionVi.trim().length >= 10)).toBe(true);
    expect(STEP_LABEL['generation']).toBe('Đời thứ'); // nhãn cho "Bước 2/6: Đời thứ"
  });
});

describe('applyAnswerToDraft', () => {
  it('bước Họ tên: "Thêm cháu Ngô Gia Bảo" → điền tên, done', () => {
    const { patch, done } = applyAnswerToDraft(stepByField('fullName'), 'Thêm cháu Ngô Gia Bảo', members);
    expect(patch).toEqual({ fullName: 'Ngô Gia Bảo' });
    expect(done).toBe(true);
  });

  it('bước Đời thứ: "người đó đời 6" → generation 6; câu chỉ có SĐT thì không điền', () => {
    expect(applyAnswerToDraft(stepByField('generation'), 'người đó đời 6', members)).toEqual({
      patch: { generation: 6 },
      done: true,
    });
    expect(applyAnswerToDraft(stepByField('generation'), 'số điện thoại 0912345678', members)).toEqual({
      patch: {},
      done: false,
    });
  });

  it('bước Quan hệ: "con của Ông Cuội" → m_chu_ba + FATHER; tên lạ → done = false để hỏi lại', () => {
    const ok = applyAnswerToDraft(stepByField('relation'), 'con của Ông Cuội', members);
    expect(ok.patch).toEqual({ relatedMemberId: 'm_chu_ba', relationType: 'FATHER' });
    expect(ok.done).toBe(true);

    const unknown = applyAnswerToDraft(stepByField('relation'), 'con của bác Tám', members);
    expect(unknown.patch).toEqual({});
    expect(unknown.done).toBe(false);
  });

  it('bước Điện thoại: điền số; thưa "không có" → bỏ qua nhưng done', () => {
    expect(applyAnswerToDraft(stepByField('phone'), 'số điện thoại 0912345678', members)).toEqual({
      patch: { phone: '0912345678' },
      done: true,
    });
    expect(applyAnswerToDraft(stepByField('phone'), 'không có', members)).toEqual({ patch: {}, done: true });
  });

  it('bước Nơi ở: "sống ở Đà Nẵng" → location; trường Nghề nghiệp gọi trực tiếp vẫn điền', () => {
    expect(applyAnswerToDraft(stepByField('location'), 'sống ở Đà Nẵng', members)).toEqual({
      patch: { location: 'Đà Nẵng' },
      done: true,
    });
    // occupation không nằm trong 6 bước nhưng applyAnswerToDraft vẫn hỗ trợ nếu gọi trực tiếp
    const occupationStep = { field: 'occupation' as const, questionVi: 'Nghề nghiệp của người đó là gì ạ?' };
    expect(applyAnswerToDraft(occupationStep, 'làm kế toán tại Quận 3', members).patch.occupation).toContain('kế toán');
  });

  it('bước Ngày giỗ: "ngày giỗ 15 tháng 7 nhuận" → đã khuất + ÂL 15/7 nhuận; "còn sống" → isDeceased false', () => {
    const deceased = applyAnswerToDraft(stepByField('memorial'), 'ngày giỗ 15 tháng 7 nhuận', members);
    expect(deceased.patch.isDeceased).toBe(true);
    // Patch luôn đủ khung memorial (mặc định null/'') để đè an toàn vào form
    expect(deceased.patch.memorial).toEqual({
      lunarDay: 15,
      lunarMonth: 7,
      isLeapMonth: true,
      graveLat: null,
      graveLng: null,
      biography: '',
    });
    expect(deceased.done).toBe(true);

    const living = applyAnswerToDraft(stepByField('memorial'), 'ông cụ vẫn còn sống', members);
    expect(living.patch).toEqual({ isDeceased: false });
    expect(living.done).toBe(true);
  });

  it('câu vô nghĩa → không điền và chưa done', () => {
    expect(applyAnswerToDraft(stepByField('fullName'), 'ờ ừ', members)).toEqual({ patch: {}, done: false });
  });
});

describe('confirmationVi', () => {
  it('đọc xác nhận đúng từng bước (họ tên, đời, ngày giỗ nhuận, còn sống)', () => {
    expect(confirmationVi(stepByField('fullName'), { fullName: 'Ngô Gia Bảo' })).toBe('Dạ, cháu đã ghi Họ tên: Ngô Gia Bảo.');
    expect(confirmationVi(stepByField('generation'), { generation: 6 })).toBe('Dạ, cháu đã ghi Đời thứ 6.');
    expect(
      confirmationVi(stepByField('memorial'), {
        isDeceased: true,
        memorial: { lunarDay: 15, lunarMonth: 7, isLeapMonth: true, graveLat: null, graveLng: null, biography: '' },
      }),
    ).toBe('Dạ, cháu đã ghi ngày giỗ 15/7 Âm lịch (nhuận).');
    expect(confirmationVi(stepByField('memorial'), { isDeceased: false })).toBe('Dạ, cháu ghi người đó vẫn đang khỏe ạ.');
  });

  it('câu hỏi lại + câu chốt có nội dung', () => {
    expect(INTERVIEW_DONE_LINE).toContain('GỬI vào hàng chờ');
  });
});
