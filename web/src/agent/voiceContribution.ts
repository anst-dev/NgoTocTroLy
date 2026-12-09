/**
 * Nhập đóng góp BẰNG GIỌNG NÓI — bot nghe → phân tích → tự điền form, người dùng chỉ xem qua bấm lưu.
 * Hai đường dẫn:
 *  - Cloud (Firebase AI Logic): gửi tệp ghi âm tới Gemini với schema JSON có hướng dẫn.
 *  - Cục bộ (mặc định, không cần mạng/khóa): Web Speech nhận dạng tiếng Việt → phân tích câu
 *    tiếng Việt bằng quy tắc (tên, đời, quan hệ "con của/vợ của", SĐT, nơi ở, nghề, ngày giỗ…).
 * Kết quả luôn là BẢN NHÁP để người dùng soát — không bao giờ tự ghi thẳng gia phả.
 */
import { findMatchingMembers } from '../domain/kinship';
import { emptyDraft, type MemberDraft } from '../domain/contribution';
import type { Member } from '../domain/types';
import type { RecordedAudio } from '../app/contracts';
import type { Result } from '../lib/utils';
import { fail, ok } from '../lib/utils';

/** Trường form mà giọng nói có thể điền sẵn (tất cả đều tuỳ chọn). */
export type ParsedContributionFields = Partial<
  Pick<MemberDraft, 'fullName' | 'aliases' | 'generation' | 'phone' | 'location' | 'occupation' | 'isDeceased' | 'relatedMemberId' | 'relationType'>
> & { memorial?: Partial<MemberDraft['memorial']> };

export interface ParsedContribution {
  transcript: string;
  fields: ParsedContributionFields;
  /** Tên quan hệ chưa resolve được (để bot hỏi lại người dùng). */
  unresolvedRelationName: string | null;
}

/** Kiểu chat tối giản dùng chung với geminiRepository (inject để test). */
export interface GeminiChatLike {
  sendMessage(input: string | GeminiPartLike[]): Promise<GeminiReplyLike>;
}
export interface GeminiPartLike {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}
export interface GeminiReplyLike {
  text?: string;
}

// ─────────────────── Bộ quy tắc phân tích câu tiếng Việt (cục bộ) ───────────────────

const normalizeSpace = (s: string) => s.replace(/\s+/g, ' ').trim();

const MARKER_SPLIT = /(số điện thoại|sdt|số\s|đời|doi|con của|vợ của|chồng của|mẹ là|cha là|bố là|ngày giỗ|sống ở|sống tại|quê ở|quê tại|ở |làm |nghề |,|;|\.)/i;

const TRIGGERS = /^(?:thêm(?:\s+thành\s+viên(?:\s+mới)?)?|bổ\s*sung|đăng\s*ký(?:\s+thành\s+viên)?|cho\s*tôi\s*thêm|ghi\s*(?:vào\s*gia\s*phả|gia\s*phả))\s*/i;

const CALLING_TITLES = /^(?:cụ|ông|bà|chú|cô|bác|anh|chị|em|cháu|be)\s+/i;

function cutAfterMarker(text: string): string {
  const m = text.search(MARKER_SPLIT);
  return m > 0 ? text.slice(0, m) : text;
}

function firstMatch(re: RegExp, text: string): RegExpExecArray | null {
  const m = re.exec(text);
  return m ?? null;
}

export function parseTranscriptToDraft(transcript: string, members: Member[]): ParsedContribution {
  const text = normalizeSpace(transcript);
  const fields: ParsedContributionFields = {};
  let unresolvedRelationName: string | null = null;

  // 1. Điện thoại
  const phoneMatch = firstMatch(/(?:số\s*điện\s*thoại|sdt|số)\s*:?\s*(\+?84[\d\s.]{9,13}|0[\d\s.]{9,12})/i, text);
  if (phoneMatch) fields.phone = phoneMatch[1].replace(/[\s.]/g, '');

  // 2. Đời thứ
  const genMatch = firstMatch(/(?:đời|doi)\s*(?:thứ\s*)?(\d{1,2})/i, text);
  if (genMatch) fields.generation = Math.min(15, Math.max(1, parseInt(genMatch[1], 10)));

  // 3. Ngày giỗ Âm lịch + đã khuất
  const memorialMatch = firstMatch(/(?:ngày\s*giỗ|giỗ)\s*(?:mùng\s*|ngày\s*)?(\d{1,2})\s*tháng\s*(\d{1,2})(?:\s*(nhuận|nhuan))?/i, text);
  if (memorialMatch) {
    fields.isDeceased = true;
    fields.memorial = {
      lunarDay: Math.min(30, Math.max(1, parseInt(memorialMatch[1], 10))),
      lunarMonth: Math.min(12, Math.max(1, parseInt(memorialMatch[2], 10))),
      isLeapMonth: !!memorialMatch[3],
    };
  } else if (/đã\s*(khuất|mất|qua\s*đời)|khuất/i.test(text)) {
    fields.isDeceased = true;
  }

  // 4. Quan hệ gắn nhánh — quét theo thứ tự ưu tiên
  const relationPatterns: Array<{ re: RegExp; type: 'FATHER' | 'MOTHER' | 'SPOUSE' }> = [
    { re: /(?:con\s*(?:trai|gái)?|trai|gái)\s*(?:của|cua)\s*/i, type: 'FATHER' },
    { re: /(?:mẹ|me)\s*(?:là|của|cua)\s*/i, type: 'MOTHER' },
    { re: /(?:cha|bố|ba)\s*(?:là|của|cua)\s*/i, type: 'FATHER' },
    { re: /vợ\s*(?:của|cua)?\s*/i, type: 'SPOUSE' },
    { re: /chồng\s*(?:của|cua)?\s*/i, type: 'SPOUSE' },
  ];
  let relationIndex = -1;
  let relationType: 'FATHER' | 'MOTHER' | 'SPOUSE' | null = null;
  for (const { re, type } of relationPatterns) {
    const m = firstMatch(re, text);
    if (m) {
      relationType = type;
      relationIndex = m.index + m[0].length;
      break;
    }
  }
  if (relationType !== null && relationIndex > -1) {
    const rest = text.slice(relationIndex);
    const nameEnd = rest.search(/(?:số\s*điện\s*thoại|sdt|,\s*|\sở\s|đời|doi|sống\s|quê\s|ngày\s*giỗ|làm\s|nghề\s|$)/i);
    const relationName = normalizeSpace(nameEnd > 0 ? rest.slice(0, nameEnd) : rest).replace(CALLING_TITLES, '');
    if (relationName.length >= 2) {
      const resolved = findMatchingMembers(relationName, members)[0];
      if (resolved) {
        fields.relatedMemberId = resolved.id;
        fields.relationType = relationType;
      } else {
        unresolvedRelationName = relationName;
        fields.relationType = relationType;
      }
    }
  }

  // 5. Nơi ở / Nghề nghiệp
  const locMatch = firstMatch(/(?:sống\s*(?:ở|tại)|quê\s*(?:ở|tại)|\sở\s)\s*([^,.;]+)/i, text);
  if (locMatch) fields.location = normalizeSpace(locMatch[1]);
  const occMatch = firstMatch(/(?:làm\s*(?:nghề)?|nghề)\s+([^,.;]+)$/i, text);
  if (occMatch) fields.occupation = normalizeSpace(occMatch[1]);

  // 6. Họ tên — phần còn lại sau trigger, trước marker có cấu trúc đầu tiên
  let nameZone = text.replace(TRIGGERS, '');
  if (relationIndex > -1) {
    // cắt phần sau quan hệ để không lọt tên quan hệ vào tên người mới
    nameZone = nameZone.slice(0, Math.max(0, nameZone.search(/(?:con\s*(?:trai|gái)?\s*(?:của|cua)|mẹ\s*(?:là|của|cua)|cha|bố|ba\s*(?:là|của|cua)|vợ|chồng)/i)));
  }
  let candidate = normalizeSpace(cutAfterMarker(nameZone)).replace(CALLING_TITLES, '').replace(/[,\.;:]+$/, '');
  if (relationType !== null && fields.fullName === undefined) {
    // "Ngô Gia Bảo con của Chú Ba" — phần trước "con của" chính là tên
    const relCut = text.replace(TRIGGERS, '').search(/(?:con\s*(?:trai|gái)?\s*(?:của|cua)|mẹ\s*(?:là|của|cua)|(?:cha|bố|ba)\s*(?:là|của|cua)|vợ\s*(?:của|cua)?|chồng\s*(?:của|cua)?)/i);
    if (relCut > 0) candidate = normalizeSpace(text.replace(TRIGGERS, '').slice(0, relCut)).replace(CALLING_TITLES, '');
  }
  if (candidate.length >= 2 && candidate.split(' ').length >= 2) {
    fields.fullName = candidate;
  } else if (candidate.length >= 2) {
    fields.fullName = candidate;
  }

  return { transcript: text, fields, unresolvedRelationName };
}

// ─────────────────── Đường dẫn Gemini (ghi âm → JSON) ───────────────────

const GEMINI_SYSTEM_PROMPT = `Bạn là bộ phân tích giọng nói tiếng Việt cho PHỤ LỤC GIA PHẢ HỌ NGÔ.
Nghe kỹ đoạn ghi âm và trích xuất thông tin thành viên, trả về DUY NHẤT một JSON (không thêm chữ nào khác) theo schema:
{"fullName": string|null, "aliases": string[]|null, "generation": number|null, "phone": string|null,
"location": string|null, "occupation": string|null, "isDeceased": boolean,
"lunarDay": number|null, "lunarMonth": number|null, "isLeapMonth": boolean,
"relationQuery": string|null, "relationType": "FATHER"|"MOTHER"|"SPOUSE"|null, "note": string|null}
QUY TẮC: chỉ lấy thông tin NGƯỜI TA NÓI, tuyệt đối không bịa; trường nào không rõ đặt null;
"con của X" → relationQuery=X, relationType="FATHER"; "mẹ là X" → "MOTHER"; "vợ/chồng của X" → "SPOUSE".`;

function extractJsonBlock(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const asString = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const asNumber = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' ? parseInt(v, 10) || null : null);
const asBool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

export async function parseAudioWithGemini(
  audio: RecordedAudio,
  chatFactory: (systemPrompt: string) => Promise<GeminiChatLike>,
): Promise<Result<ParsedContribution>> {
  try {
    const buf = new Uint8Array(await audio.blob.arrayBuffer());
    let binary = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < buf.length; i += CHUNK) {
      binary += String.fromCharCode(...buf.subarray(i, i + CHUNK));
    }
    const chat = await chatFactory(GEMINI_SYSTEM_PROMPT);
    const reply = await chat.sendMessage([
      { inlineData: { mimeType: audio.mimeType || 'audio/webm', data: btoa(binary) } },
      { text: 'Trích xuất thông tin thành viên trong đoạn ghi âm này theo schema đã cho.' },
    ]);
    const json = extractJsonBlock(reply.text ?? '');
    if (!json) return fail('Gemini không trả JSON hiểu được — hãy thử nói lại chậm hơn.');

    const fields: ParsedContributionFields = {};
    const fullName = asString(json.fullName);
    if (fullName) fields.fullName = fullName;
    const aliases = Array.isArray(json.aliases) ? json.aliases.filter((a): a is string => typeof a === 'string' && !!a.trim()) : null;
    if (aliases && aliases.length > 0) fields.aliases = aliases;
    const generation = asNumber(json.generation);
    if (generation !== null) fields.generation = Math.min(15, Math.max(1, generation));
    const phone = asString(json.phone);
    if (phone) fields.phone = phone.replace(/[^\d+]/g, '');
    const location = asString(json.location);
    if (location) fields.location = location;
    const occupation = asString(json.occupation);
    if (occupation) fields.occupation = occupation;
    const isDeceased = asBool(json.isDeceased) ?? (asNumber(json.lunarDay) !== null && asNumber(json.lunarMonth) !== null);
    if (isDeceased) fields.isDeceased = true;
    const lunarDay = asNumber(json.lunarDay);
    const lunarMonth = asNumber(json.lunarMonth);
    if (lunarDay !== null && lunarMonth !== null) {
      fields.isDeceased = true;
      fields.memorial = { lunarDay, lunarMonth, isLeapMonth: asBool(json.isLeapMonth) ?? false };
    }
    const relationTypeRaw = asString(json.relationType);
    const relationQuery = asString(json.relationQuery);
    if (relationTypeRaw === 'FATHER' || relationTypeRaw === 'MOTHER' || relationTypeRaw === 'SPOUSE') {
      fields.relationType = relationTypeRaw;
    }
    let unresolvedRelationName: string | null = null;
    if (relationQuery && fields.relationType) {
      // members được resolve ở tầng gọi (bot) — ở đây chỉ giữ tên qua field phụ
      fields.relatedMemberId = `query:${relationQuery}`;
      unresolvedRelationName = relationQuery;
    }
    return ok({ transcript: asString(json.note) ?? '', fields, unresolvedRelationName });
  } catch (e) {
    return fail(e);
  }
}

export const __internals = { emptyDraft };
