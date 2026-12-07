/**
 * Đóng góp thông tin dòng họ — mô hình + chuẩn hóa + kiểm duyệt (làm giàu dữ liệu chuẩn).
 * Người thân bất kỳ có thể gửi bản nháp thành viên mới / chỉnh sửa người có sẵn;
 * bản nháp nằm trong HÀNG CHỜ (PENDING), Ban trị sự duyệt (APPROVED) mới ghi vào gia phả chính.
 * Lưu cục bộ localStorage; khi đăng nhập Cloud sẽ đồng bộ collection `contributions`.
 */
import { facebookProfileUrl } from '../lib/utils';
import { findMatchingMembers, normalizeVietnamese } from './kinship';
import type { Member, RelationType } from './types';

export type ContributionKind = 'NEW_MEMBER' | 'CORRECTION';
export type ContributionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** Bản nháp chuẩn hóa — mọi trường đủ để dựng Member + Relationship khi duyệt. */
export interface MemberDraft {
  fullName: string;
  aliases: string[];
  /** Đời thứ 1..15; null = chưa khai (chặn duyệt). */
  generation: number | null;
  phone: string;
  /** Link trang Facebook cá nhân (facebook.com/ten hoặc URL đầy đủ) — optional, normalizeDraft luôn trả ''. */
  facebookLink?: string;
  location: string;
  occupation: string;
  mentorTags: string[];
  isMentorAvailable: boolean;
  /** Ảnh chân dung nén (JPEG qua canvas, ≤200KB); '' = không có. */
  avatarUrl: string;
  isDeceased: boolean;
  memorial: {
    lunarDay: number | null;
    lunarMonth: number | null;
    isLeapMonth: boolean;
    graveLat: number | null;
    graveLng: number | null;
    biography: string;
  };
  /** Gắn nhánh với thành viên có sẵn (id) + loại quan hệ từ người đóng góp nhìn về người đó. */
  relatedMemberId: string | null;
  relationType: RelationType | null;
  /** Với CORRECTION: id thành viên trong gia phả cần sửa thông tin. */
  targetMemberId: string | null;
}

export interface Contribution {
  id: string;
  kind: ContributionKind;
  status: ContributionStatus;
  draft: MemberDraft;
  submitterName: string;
  submitterContact: string;
  /** Ghi chú tự do của người đóng góp (quan hệ thực tế, nguồn tin…). */
  note: string;
  createdAtMillis: number;
  reviewedAtMillis: number | null;
  reviewNote: string;
}

export const CONTRIBUTIONS_STORAGE_KEY = 'ngotoc.contributions.v1';

export function emptyDraft(): MemberDraft {
  return {
    fullName: '',
    aliases: [],
    generation: null,
    phone: '',
    location: '',
    occupation: '',
    mentorTags: [],
    isMentorAvailable: false,
    avatarUrl: '',
    isDeceased: false,
    memorial: { lunarDay: null, lunarMonth: null, isLeapMonth: false, graveLat: null, graveLng: null, biography: '' },
    relatedMemberId: null,
    relationType: null,
    targetMemberId: null,
  };
}

// ───────────────────────── Lưu trữ hàng chờ ─────────────────────────

export function loadContributions(storage: Storage | null): Contribution[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(CONTRIBUTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is Contribution =>
        !!c && typeof c === 'object' && typeof (c as Contribution).id === 'string' && !!(c as Contribution).draft,
    );
  } catch {
    return [];
  }
}

export function saveContributions(storage: Storage | null, list: Contribution[]): void {
  if (!storage) return;
  try {
    storage.setItem(CONTRIBUTIONS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // đầy quota / chế độ riêng tư — bỏ qua lặng lẽ
  }
}

// ───────────────────────── Chuẩn hóa & kiểm duyệt ─────────────────────────

export interface DraftIssues {
  /** Lỗi chặn duyệt/gửi — keyed theo trường. */
  errors: Partial<Record<keyof MemberDraft | 'memorial' | 'relation' | 'target', string>>;
  /** Cảnh báo không chặn (trùng tên, đời lệch…). */
  warnings: string[];
}

const cleanPhone = (raw: string): string => raw.replace(/[^\d+]/g, '');

export function normalizeDraft(raw: MemberDraft): MemberDraft {
  const phone = cleanPhone(raw.phone);
  return {
    ...raw,
    fullName: raw.fullName.replace(/\s+/g, ' ').trim(),
    aliases: raw.aliases.map((a) => a.trim()).filter(Boolean),
    generation: raw.generation === null ? null : Math.min(15, Math.max(1, Math.round(raw.generation))),
    phone,
    // `?? ''` cho bản nháp cũ trong localStorage chưa có trường này
    facebookLink: (raw.facebookLink ?? '').trim(),
    location: raw.location.trim(),
    occupation: raw.occupation.trim(),
    mentorTags: raw.mentorTags.map((t) => t.trim()).filter(Boolean),
    memorial: { ...raw.memorial, biography: raw.memorial.biography.trim() },
  };
}

/**
 * Kiểm tra bản nháp trước khi GỬI (người đóng góp) và trước khi DUYỆT (Ban trị sự).
 * `members` = gia phả chuẩn hiện hành để đối chiếu trùng/đời.
 */
export function validateDraft(raw: MemberDraft, members: Member[], kind: ContributionKind): DraftIssues {
  const d = normalizeDraft(raw);
  const errors: DraftIssues['errors'] = {};
  const warnings: string[] = [];

  // Họ tên
  if (d.fullName.length < 2) {
    errors.fullName = 'Họ và tên cần ít nhất 2 ký tự.';
  } else if (normalizeVietnamese(d.fullName.split(' ')[0]) !== 'ngo') {
    warnings.push('Họ đệm không phải "Ngô" — hãy kiểm tra lại chính tả (chi họ Ngô).');
  }

  // Đời thứ
  if (d.generation === null) {
    errors.generation = 'Chưa khai đời thứ (1–15).';
  }

  // Điện thoại (nếu có)
  if (d.phone && !/^(\+?84|0)\d{9,10}$/.test(d.phone)) {
    errors.phone = 'Số điện thoại chưa đúng định dạng Việt Nam (VD: 0912345678).';
  }

  // Link Facebook — chỉ cảnh báo, không chặn (sai sẽ dùng tìm kiếm thay thế trong Danh bạ)
  if (d.facebookLink && facebookProfileUrl(d.facebookLink) === null) {
    warnings.push('Link Facebook nên là địa chỉ trang cá nhân (VD: facebook.com/ten) — hiện sẽ dùng tìm kiếm thay thế.');
  }

  // Ngày giỗ khi đã khuất
  if (d.isDeceased) {
    const { lunarDay, lunarMonth } = d.memorial;
    if (lunarDay === null || lunarMonth === null) {
      errors.memorial = 'Người đã khuất cần ngày giỗ Âm lịch (ngày 1–30, tháng 1–12).';
    } else if (lunarDay < 1 || lunarDay > 30 || lunarMonth < 1 || lunarMonth > 12) {
      errors.memorial = 'Ngày giỗ Âm lịch ngoài phạm vi (ngày 1–30, tháng 1–12).';
    }
  }

  // Gắn nhánh quan hệ
  if (d.relatedMemberId !== null) {
    if (d.relationType === null) {
      errors.relation = 'Đã chọn người gắn nhánh nhưng chưa chọn loại quan hệ.';
    } else if (d.generation !== null) {
      const target = members.find((m) => m.id === d.relatedMemberId);
      if (!target) {
        errors.relation = 'Người gắn nhánh không còn trong gia phả.';
      } else {
        const diff = d.generation - target.generation;
        const hint =
          d.relationType === 'FATHER' || d.relationType === 'MOTHER'
            ? diff !== -1 ? 'thường là đời ngay trên (chênh 1 đời)' : ''
            : d.relationType === 'SPOUSE'
              ? diff !== 0 ? 'thường cùng đời' : ''
              : diff !== 1 ? 'thường là đời ngay dưới (chênh 1 đời)' : '';
        if (hint) warnings.push(`Đời thứ khai báo lệch thường lệ: quan hệ này ${hint}.`);
      }
    }
  }

  // Chỉnh sửa người có sẵn
  if (kind === 'CORRECTION' && (d.targetMemberId === null || !members.some((m) => m.id === d.targetMemberId))) {
    errors.target = 'Hãy chọn chính xác người cần chỉnh sửa trong gia phả.';
  }

  // Trùng lặp — cảnh báo kèm gợi ý (không chặn: có thể là người thật sự mới)
  if (d.fullName.length >= 2 && errors.fullName === undefined) {
    const similar = findMatchingMembers(d.fullName, members).slice(0, 3);
    if (similar.length > 0) {
      const list = similar.map((m) => `${m.fullName} (Đời ${m.generation})`).join(', ');
      warnings.push(
        kind === 'NEW_MEMBER'
          ? `Có thể trùng người đã có trong gia phả: ${list}. Nếu đúng một người, hãy dùng "Chỉnh sửa người có sẵn".`
          : `Tên gần khớp: ${list} — chắc chắn bạn đang sửa đúng người?`,
      );
    }
  }

  return { errors, warnings };
}

/** Có lỗi chặn gửi/duyệt không? */
export const hasBlockingErrors = (issues: DraftIssues): boolean => Object.keys(issues.errors).length > 0;

/** Dựng thông điệp tóm tắt thân thiện cho bot hiển thị trước khi gửi. */
export function draftSummaryLines(d: MemberDraft, kind: ContributionKind, members: Member[]): string[] {
  const lines: string[] = [];
  const target = d.targetMemberId ? members.find((m) => m.id === d.targetMemberId) : undefined;
  lines.push(kind === 'NEW_MEMBER' ? `Hồ sơ mới: ${d.fullName}` : `Chỉnh sửa: ${target?.fullName ?? d.fullName}`);
  if (d.generation !== null) lines.push(`Đời thứ ${d.generation}`);
  if (d.aliases.length > 0) lines.push(`Biệt danh: ${d.aliases.join(', ')}`);
  if (d.phone) lines.push(`Điện thoại/Zalo: ${d.phone}`);
  if (d.facebookLink) lines.push(`Facebook: ${d.facebookLink}`);
  if (d.location) lines.push(`Nơi ở: ${d.location}`);
  if (d.occupation) lines.push(`Nghề nghiệp: ${d.occupation}`);
  if (d.isMentorAvailable && d.mentorTags.length > 0) lines.push(`Sẵn sàng cố vấn: ${d.mentorTags.join(', ')}`);
  if (d.isDeceased && d.memorial.lunarDay !== null && d.memorial.lunarMonth !== null) {
    lines.push(`Ngày giỗ: ${d.memorial.lunarDay}/${d.memorial.lunarMonth}${d.memorial.isLeapMonth ? ' (nhuận)' : ''} Âm lịch`);
  }
  if (d.memorial.graveLat !== null && d.memorial.graveLng !== null) {
    lines.push(`Vị trí mộ phần đã định vị (${d.memorial.graveLat.toFixed(5)}, ${d.memorial.graveLng.toFixed(5)})`);
  }
  const related = d.relatedMemberId ? members.find((m) => m.id === d.relatedMemberId) : undefined;
  if (related && d.relationType) {
    const rel = d.relationType === 'FATHER' ? 'con của' : d.relationType === 'MOTHER' ? 'con của' : d.relationType === 'SPOUSE' ? 'vợ/chồng của' : 'cha/mẹ của';
    lines.push(`Gắn nhánh: ${rel} ${related.fullName} (Đời ${related.generation})`);
  }
  return lines;
}
