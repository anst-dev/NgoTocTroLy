/**
 * Đồng bộ hàng chờ đóng góp lên Cloud Firestore (collection `contributions`) — W9:
 * - contributionToMap / docToContribution: mapper thuần 2 chiều (doc thiếu trường bắt buộc → null).
 * - mergeContributionLists: gộp doc Cloud về hàng chờ cục bộ theo id — CLOUD THẮNG khi trùng id,
 *   bản cục bộ giữ nguyên nếu Cloud chưa có (PENDING gửi khi offline chưa kịp push).
 */
import type { DocData } from '../app/contracts';
import type { Contribution, ContributionKind, ContributionStatus, MemberDraft } from '../domain/contribution';
import { RELATION_TYPES, type RelationType } from '../domain/types';

export const CONTRIBUTIONS_COLLECTION = 'contributions';

const CONTRIBUTION_KINDS: readonly ContributionKind[] = ['NEW_MEMBER', 'CORRECTION'];
const CONTRIBUTION_STATUSES: readonly ContributionStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];

const asString = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const asNumber = (v: unknown): number | null => (typeof v === 'number' ? v : null);
const nonBlank = (v: string | null): string | null => (v !== null && v.trim() !== '' ? v : null);
const strOr = (v: unknown, dflt: string): string => asString(v) ?? dflt;
const boolOr = (v: unknown, dflt: boolean): boolean => (typeof v === 'boolean' ? v : dflt);
const numOr = (v: unknown, dflt: number | null): number | null => {
  const n = asNumber(v);
  return n === null ? dflt : Math.trunc(n);
};
const stringList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const asEnum = <T extends string>(allowed: readonly T[], v: unknown): T | null => {
  const s = asString(v);
  return s !== null && (allowed as readonly string[]).includes(s) ? (s as T) : null;
};
const asMap = (v: unknown): DocData | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as DocData) : null;

const draftToMap = (d: MemberDraft): DocData => ({
  full_name: d.fullName,
  aliases: d.aliases,
  generation: d.generation,
  phone: d.phone,
  facebook_link: d.facebookLink ?? '',
  location: d.location,
  occupation: d.occupation,
  mentor_tags: d.mentorTags,
  is_mentor_available: d.isMentorAvailable,
  avatar_url: d.avatarUrl,
  is_deceased: d.isDeceased,
  memorial: {
    lunar_day: d.memorial.lunarDay,
    lunar_month: d.memorial.lunarMonth,
    is_leap_month: d.memorial.isLeapMonth,
    grave_lat: d.memorial.graveLat,
    grave_lng: d.memorial.graveLng,
    biography: d.memorial.biography,
  },
  related_member_id: d.relatedMemberId,
  relation_type: d.relationType,
  target_member_id: d.targetMemberId,
});

const mapToDraft = (m: DocData): MemberDraft => {
  const memorialMap = asMap(m['memorial']);
  return {
    fullName: strOr(m['full_name'], ''),
    aliases: stringList(m['aliases']),
    generation: numOr(m['generation'], null),
    phone: strOr(m['phone'], ''),
    // Doc cũ chưa có link Facebook → ''
    facebookLink: strOr(m['facebook_link'], ''),
    location: strOr(m['location'], ''),
    occupation: strOr(m['occupation'], ''),
    mentorTags: stringList(m['mentor_tags']),
    isMentorAvailable: boolOr(m['is_mentor_available'], false),
    avatarUrl: strOr(m['avatar_url'], ''),
    isDeceased: boolOr(m['is_deceased'], false),
    memorial: {
      lunarDay: numOr(memorialMap?.['lunar_day'], null),
      lunarMonth: numOr(memorialMap?.['lunar_month'], null),
      isLeapMonth: boolOr(memorialMap?.['is_leap_month'], false),
      // Tọa độ GPS giữ số lẻ (không trunc như ngày/tháng ÂL)
      graveLat: asNumber(memorialMap?.['grave_lat']),
      graveLng: asNumber(memorialMap?.['grave_lng']),
      biography: strOr(memorialMap?.['biography'], ''),
    },
    relatedMemberId: strOr(m['related_member_id'], '') || null,
    relationType: asEnum<RelationType>(RELATION_TYPES, m['relation_type']),
    targetMemberId: strOr(m['target_member_id'], '') || null,
  };
};

/** Contribution → Map Firestore (author_uid dùng cho rules + truy vấn của member). */
export function contributionToMap(c: Contribution, authorUid: string): DocData {
  return {
    id: c.id,
    kind: c.kind,
    status: c.status,
    draft: draftToMap(c.draft),
    submitter_name: c.submitterName,
    submitter_contact: c.submitterContact,
    note: c.note,
    created_at: c.createdAtMillis,
    reviewed_at: c.reviewedAtMillis,
    review_note: c.reviewNote,
    author_uid: authorUid,
  };
}

/** Map Firestore → Contribution; thiếu kind / draft / draft.full_name → null (doc lỗi bỏ qua). */
export function docToContribution(docId: string, data: DocData | undefined): Contribution | null {
  if (data === undefined) return null;
  const kind = asEnum(CONTRIBUTION_KINDS, data['kind']);
  const draftMap = asMap(data['draft']);
  const fullName = draftMap !== null ? nonBlank(asString(draftMap['full_name'])) : null;
  if (kind === null || draftMap === null || fullName === null) return null;
  return {
    id: nonBlank(asString(data['id'])) ?? docId,
    kind,
    status: asEnum(CONTRIBUTION_STATUSES, data['status']) ?? 'PENDING',
    draft: mapToDraft(draftMap),
    submitterName: strOr(data['submitter_name'], ''),
    submitterContact: strOr(data['submitter_contact'], ''),
    note: strOr(data['note'], ''),
    createdAtMillis: asNumber(data['created_at']) ?? Date.now(),
    reviewedAtMillis: asNumber(data['reviewed_at']),
    reviewNote: strOr(data['review_note'], ''),
  };
}

/** Gộp theo id: Cloud thắng khi trùng; bản cục bộ Cloud chưa có thì giữ; sắp mới nhất lên đầu. */
export function mergeContributionLists(local: Contribution[], remote: Contribution[]): Contribution[] {
  const byId = new Map<string, Contribution>();
  for (const c of local) byId.set(c.id, c);
  for (const c of remote) byId.set(c.id, c);
  return [...byId.values()].sort((a, b) => b.createdAtMillis - a.createdAtMillis);
}
