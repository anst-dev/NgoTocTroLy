/**
 * Chế độ PHỎNG VẤN hội thoại từng bước — cho người lớn tuổi không quen nói một câu dài:
 * mỗi vòng chỉ nghe MỘT câu trả lời → applyAnswerToDraft điền form → TTS đọc xác nhận + câu hỏi kế.
 * Thuần dữ liệu để test; reuse parseTranscriptToDraft cho từng câu trả lời.
 */
import { findMatchingMembers } from '../../domain/kinship';
import { emptyDraft, type MemberDraft } from '../../domain/contribution';
import { parseTranscriptToDraft } from '../../agent/voiceContribution';
import type { Member } from '../../domain/types';

export type InterviewField =
  | 'fullName'
  | 'generation'
  | 'relation'
  | 'phone'
  | 'location'
  | 'occupation'
  | 'memorial';

export interface InterviewStep {
  field: InterviewField;
  questionVi: string;
}

/** 6 bước phỏng vấn, xưng hô kính ngữ bác/cô/chú. */
export const INTERVIEW_STEPS: InterviewStep[] = [
  { field: 'fullName', questionVi: 'Bác/cô/chú cho cháu xin HỌ TÊN của người cần bổ sung nhé ạ?' },
  { field: 'generation', questionVi: 'Người đó thuộc ĐỜI THỨ MẤY trong gia phả ạ? Ví dụ: đời 6.' },
  { field: 'relation', questionVi: 'Người đó là CON CỦA ai, hay VỢ/CHỒNG của ai trong gia phả ạ?' },
  { field: 'phone', questionVi: 'Nếu tiện, cho cháu xin SỐ ĐIỆN THOẠI hoặc Zalo của người đó ạ? Không có thì thưa "không" nhé ạ.' },
  { field: 'location', questionVi: 'Bác/cô/chú cho cháu hỏi người đó đang SỐNG Ở ĐÂU ạ?' },
  { field: 'memorial', questionVi: 'Nếu người đó ĐÃ KHUẤT, cho cháu xin NGÀY GIỖ ÂM LỊCH (ví dụ: ngày giỗ 15 tháng 7) ạ? Còn sống thì thưa "còn sống" nhé ạ.' },
];

/** Nhãn ngắn cho thanh tiến trình "Bước 2/6: Đời thứ". */
export const STEP_LABEL: Record<InterviewField, string> = {
  fullName: 'Họ tên',
  generation: 'Đời thứ',
  relation: 'Quan hệ',
  phone: 'Điện thoại',
  location: 'Nơi ở',
  occupation: 'Nghề nghiệp',
  memorial: 'Ngày giỗ',
};

const SKIP_ANSWER = /^(không|ko|khong|không có|khong co|ko co|chưa có|chua co|bỏ qua|bo qua|không nhớ|không rõ|không cần)(\s+(ạ|nhé))?$/i;
const LIVING_ANSWER = /(còn\s*sống|con\s*song|vẫn\s*còn|van\s*con|chưa\s.*(khuất|mất|qua\s*đời))/i;

/**
 * Áp câu trả lời nói cho đúng bước phỏng vấn — trả patch để đè vào form;
 * `done` = bước này đã xong (hiểu được hoặc được bỏ qua) → đọc câu hỏi kế, không thì hỏi lại.
 */
export function applyAnswerToDraft(
  step: InterviewStep,
  rawAnswer: string,
  members: Member[],
): { patch: Partial<MemberDraft>; done: boolean } {
  const answer = rawAnswer.replace(/\s+/g, ' ').trim();
  if (answer !== '' && SKIP_ANSWER.test(answer)) return { patch: {}, done: true };
  const parsed = parseTranscriptToDraft(answer, members);
  const { fields } = parsed;
  const patch: Partial<MemberDraft> = {};
  switch (step.field) {
    case 'fullName':
      // Tên phải có ít nhất 2 từ và mỗi từ ≥2 ký tự — tránh điền tiếng ồn vô nghĩa vào form
      if (fields.fullName !== undefined) {
        const words = fields.fullName.split(' ').filter((w) => w.length >= 2);
        if (words.length >= 2) patch.fullName = fields.fullName;
      }
      break;
    case 'generation':
      if (fields.generation !== undefined) patch.generation = fields.generation;
      break;
    case 'relation':
      // Quan hệ → resolve tên qua findMatchingMembers; chưa rõ thì hỏi lại (done = false)
      if (fields.relatedMemberId !== undefined) {
        patch.relatedMemberId = fields.relatedMemberId;
        patch.relationType = fields.relationType ?? 'FATHER';
      } else if (parsed.unresolvedRelationName !== null) {
        const hit = findMatchingMembers(parsed.unresolvedRelationName, members)[0];
        if (hit !== undefined) {
          patch.relatedMemberId = hit.id;
          patch.relationType = fields.relationType ?? 'FATHER';
        }
      }
      break;
    case 'phone':
      if (fields.phone !== undefined) patch.phone = fields.phone;
      break;
    case 'location':
      if (fields.location !== undefined) patch.location = fields.location;
      break;
    case 'occupation':
      if (fields.occupation !== undefined) patch.occupation = fields.occupation;
      break;
    case 'memorial':
      if (fields.memorial !== undefined) {
        patch.isDeceased = true;
        // Parse chỉ trả ngày/tháng ÂL → đấy đủ khung memorial mặc định để patch khớp kiểu MemberDraft
        patch.memorial = { ...emptyDraft().memorial, ...fields.memorial };
      } else if (LIVING_ANSWER.test(answer)) {
        patch.isDeceased = false;
      } else if (fields.isDeceased === true) {
        patch.isDeceased = true; // đã khuất nhưng chưa rõ ngày giỗ — Ban trị sự sẽ hỏi thêm
      }
      break;
  }
  return { patch, done: Object.keys(patch).length > 0 };
}

/** Câu xác nhận đọc bằng TTS sau khi điền được một bước (done = true, patch khác rỗng). */
export function confirmationVi(step: InterviewStep, patch: Partial<MemberDraft>): string {
  switch (step.field) {
    case 'fullName':
      return `Dạ, cháu đã ghi Họ tên: ${patch.fullName ?? ''}.`;
    case 'generation':
      return `Dạ, cháu đã ghi Đời thứ ${patch.generation ?? ''}.`;
    case 'relation':
      return 'Dạ, cháu đã gắn quan hệ với người thân trong gia phả.';
    case 'phone':
      return `Dạ, cháu đã ghi số điện thoại: ${patch.phone ?? ''}.`;
    case 'location':
      return `Dạ, cháu đã ghi nơi ở: ${patch.location ?? ''}.`;
    case 'occupation':
      return `Dạ, cháu đã ghi nghề nghiệp: ${patch.occupation ?? ''}.`;
    case 'memorial':
      if (patch.memorial !== undefined && patch.memorial.lunarDay !== null && patch.memorial.lunarMonth !== null) {
        return `Dạ, cháu đã ghi ngày giỗ ${patch.memorial.lunarDay}/${patch.memorial.lunarMonth} Âm lịch${patch.memorial.isLeapMonth ? ' (nhuận)' : ''}.`;
      }
      return patch.isDeceased === false ? 'Dạ, cháu ghi người đó vẫn đang khỏe ạ.' : 'Dạ, cháu ghi người đó đã khuất ạ.';
  }
}

/** Câu báo khi nghe không rõ — đọc rồi hỏi lại đúng câu cũ. */
export const REPEAT_QUESTION_LINE = 'Cháu chưa nghe rõ câu trả lời, mời bác/cô/chú nói lại giúp ạ.';

/** Câu chốt khi hỏi đủ 6 bước. */
export const INTERVIEW_DONE_LINE =
  'Dạ, cháu đã hỏi đủ thông tin. Bác/cô/chú xem lại form rồi bấm GỬI vào hàng chờ duyệt nhé ạ. Cháu cảm ơn nhiều ạ.';
