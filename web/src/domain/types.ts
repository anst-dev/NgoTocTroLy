/**
 * Mô hình dữ liệu 2 tầng — port của domain/model/ClanModels.kt và ChatModels.kt (Android).
 * Tầng 1 (Public RAG): tri thức công khai ngotoc.vn. Tầng 2 (Private DB): chi họ nội bộ.
 */

export type RelationType = 'FATHER' | 'MOTHER' | 'SPOUSE' | 'CHILD';
export type RsvpStatus = 'JOINED' | 'DECLINED';
export type SupportVisibility = 'ALL_CLAN' | 'CORE_ELDERS_ONLY';
export type SupportStatus = 'OPEN' | 'RESOLVED';
export type KnowledgeCategory = 'LICH_SU' | 'DAI_PHA' | 'DANH_NHAN' | 'DI_TICH' | 'THONG_BAO';

export const RELATION_TYPES: readonly RelationType[] = ['FATHER', 'MOTHER', 'SPOUSE', 'CHILD'];
export const SUPPORT_VISIBILITIES: readonly SupportVisibility[] = ['ALL_CLAN', 'CORE_ELDERS_ONLY'];
export const KNOWLEDGE_CATEGORIES: readonly KnowledgeCategory[] = ['LICH_SU', 'DAI_PHA', 'DANH_NHAN', 'DI_TICH', 'THONG_BAO'];

export const VISIBILITY_LABEL: Record<SupportVisibility, string> = {
  ALL_CLAN: 'Toàn chi họ',
  CORE_ELDERS_ONLY: 'Chỉ Bô lão / Ban trị sự',
};
export const SUPPORT_STATUS_LABEL: Record<SupportStatus, string> = {
  OPEN: 'Đang cần hỗ trợ',
  RESOLVED: 'Đã hoàn thành',
};
export const CATEGORY_LABEL: Record<KnowledgeCategory, string> = {
  LICH_SU: 'Lịch sử',
  DAI_PHA: 'Đại phả',
  DANH_NHAN: 'Danh nhân',
  DI_TICH: 'Di tích thờ tự',
  THONG_BAO: 'Thông báo',
};

/** 3.1 members — luôn tách riêng lunarDay, lunarMonth, isLeapMonth, không lưu cứng ngày Dương. */
export interface MemorialInfo {
  lunarDay: number;
  lunarMonth: number;
  isLeapMonth: boolean;
  graveLat: number | null;
  graveLng: number | null;
  biography: string;
}

export interface Member {
  id: string;
  fullName: string;
  aliases: string[];
  generation: number;
  isDeceased: boolean;
  avatarUrl: string;
  phone: string;
  zaloLink: string;
  /** Link trang cá nhân Facebook — optional vì dữ liệu cũ / doc Cloud cũ chưa có trường này. */
  facebookLink?: string;
  location: string;
  occupation: string;
  mentorTags: string[];
  isMentorAvailable: boolean;
  memorialInfo: MemorialInfo | null;
}

/** 3.2 relationships — fromMemberId → toMemberId (con → cha/mẹ với FATHER/MOTHER). */
export interface Relationship {
  id: string;
  fromMemberId: string;
  toMemberId: string;
  relationType: RelationType;
}

/** 3.3 tet_schedules — lịch trình đi chúc Tết. */
export interface TetParticipant {
  memberId: string;
  memberName: string;
  status: RsvpStatus;
}

export interface TetSchedule {
  id: string;
  title: string;
  startTimeIso: string;
  stops: string[];
  leaderName: string;
  participants: TetParticipant[];
}

/** 3.4 support_requests — Vòng tròn hỗ trợ. */
export interface SupportRequest {
  id: string;
  title: string;
  description: string;
  visibility: SupportVisibility;
  status: SupportStatus;
  createdBy: string;
  createdByName: string;
  createdAtMillis: number;
}

/** 3.5 ngotoc_knowledge — Tầng Đại tộc (Public RAG từ https://ngotoc.vn/). */
export interface NgoTocKnowledge {
  id: string;
  category: KnowledgeCategory;
  title: string;
  contentChunk: string;
  sourceUrl: string;
  keywords: string[];
}

/** Dữ liệu tổng hợp trả ra từ Tool Execution. */
export interface UpcomingMemorial {
  member: Member;
  relationLabel: string;
  lunarDateText: string;
  solarDateText: string;
  daysRemaining: number;
}

export interface MemberWithRelation {
  member: Member;
  suggestedAddressing: string;
  relationSummary: string;
}

export type UiType =
  | 'TEXT'
  | 'MEMORIAL_CARD'
  | 'MEMBER_CARD'
  | 'TET_RSVP_CARD'
  | 'MENTOR_LIST_CARD'
  | 'SUPPORT_CARD'
  | 'HISTORY_STORY_CARD'
  | 'CONFIRM_WRITE_CARD';

export type MessageSender = 'USER' | 'ASSISTANT';
export type ConfirmWriteState = 'PENDING' | 'CONFIRMED' | 'CANCELLED';

/** Các hành động ghi dữ liệu cần xác nhận từ người dùng (Human-in-the-Loop). */
export type PendingWriteAction =
  | {
      kind: 'CreateSupportRequest';
      title: string;
      description: string;
      visibility: SupportVisibility;
      createdBy: string;
      createdByName: string;
    }
  | { kind: 'CreateTetSchedule'; title: string; startTimeIso: string; stops: string[]; leaderName: string }
  | {
      kind: 'UpsertMember';
      existingMemberId: string | null;
      fullName: string;
      aliases: string[];
      generation: number;
      phone: string;
      location: string;
      occupation: string;
      isDeceased: boolean;
      memorialInfo: MemorialInfo | null;
    };

export type RichCardPayload =
  | { uiType: 'TEXT' }
  | { uiType: 'MEMORIAL_CARD'; memorials: UpcomingMemorial[] }
  | { uiType: 'MEMBER_CARD'; memberWithRelation: MemberWithRelation }
  | { uiType: 'TET_RSVP_CARD'; schedule: TetSchedule }
  | { uiType: 'MENTOR_LIST_CARD'; queryTopic: string; mentors: Member[] }
  | { uiType: 'SUPPORT_CARD'; requests: SupportRequest[] }
  | { uiType: 'HISTORY_STORY_CARD'; knowledge: NgoTocKnowledge; sourceAttribution: string }
  | {
      uiType: 'CONFIRM_WRITE_CARD';
      action: PendingWriteAction;
      state: ConfirmWriteState;
      resultNote: string | null;
    };

export const MANDATORY_NGOTOC_ATTRIBUTION = 'Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)';

export interface ChatMessage {
  id: string;
  sender: MessageSender;
  text: string;
  speechText: string;
  payload: RichCardPayload;
  toolUsed: string | null;
  isSampleAiOutput: boolean;
  timestampMillis: number;
}

export interface ClanDb {
  members: Member[];
  relationships: Relationship[];
  tetSchedules: TetSchedule[];
  supportRequests: SupportRequest[];
  knowledge: NgoTocKnowledge[];
}

export type Collection = keyof ClanDb;

export const COLLECTIONS: readonly Collection[] = ['members', 'relationships', 'tetSchedules', 'supportRequests', 'knowledge'];

/** Tiêu đề & các trường tóm tắt của thẻ CONFIRM_WRITE_CARD (port của PendingWriteAction.actionTitle / summaryFields). */
export function pendingActionTitle(action: PendingWriteAction): string {
  switch (action.kind) {
    case 'CreateSupportRequest':
      return 'Tạo yêu cầu Vòng tròn hỗ trợ';
    case 'CreateTetSchedule':
      return 'Tạo tuyến lịch chúc Tết mới';
    case 'UpsertMember':
      return action.existingMemberId === null ? 'Thêm thành viên mới vào gia phả' : 'Cập nhật thông tin thành viên';
  }
}

export function pendingActionSummaryFields(action: PendingWriteAction): [string, string][] {
  switch (action.kind) {
    case 'CreateSupportRequest':
      return [
        ['Tiêu đề', action.title],
        ['Nội dung', action.description],
        ['Phạm vi hiển thị', VISIBILITY_LABEL[action.visibility]],
        ['Người đề xuất', action.createdByName],
      ];
    case 'CreateTetSchedule':
      return [
        ['Tuyến chúc Tết', action.title],
        ['Thời gian dự kiến', action.startTimeIso],
        ['Các điểm đến', action.stops.join(' → ')],
        ['Trưởng đoàn', action.leaderName],
      ];
    case 'UpsertMember': {
      const fields: [string, string][] = [['Họ và tên', action.fullName]];
      if (action.aliases.length > 0) fields.push(['Tên thường gọi / Biệt danh', action.aliases.join(', ')]);
      fields.push(['Đời thứ', `Đời ${action.generation}`]);
      if (action.phone.trim() !== '') fields.push(['Số điện thoại', action.phone]);
      if (action.location.trim() !== '') fields.push(['Nơi sinh sống', action.location]);
      if (action.occupation.trim() !== '') fields.push(['Nghề nghiệp', action.occupation]);
      if (action.isDeceased && action.memorialInfo) {
        const leap = action.memorialInfo.isLeapMonth ? ' (Nhuận)' : '';
        fields.push(['Ngày giỗ Âm lịch', `${action.memorialInfo.lunarDay}/${action.memorialInfo.lunarMonth}${leap} ÂL`]);
      }
      return fields;
    }
  }
}
