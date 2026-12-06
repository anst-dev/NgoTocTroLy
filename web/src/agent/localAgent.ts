/**
 * Triển khai AI mẫu cục bộ (khi chưa kích hoạt Firebase AI Logic) — port của PlaceholderClanAiRepository (AiRepository.kt).
 * Định tuyến câu hỏi vào đúng công cụ dữ liệu thật (ClanRepository) để bảo đảm chống bịa đặt,
 * đồng thời gắn cờ isSampleAiOutput = true để giao diện hiển thị thông báo rõ ràng.
 */
import type { AgentContext, AiRepository, ClanRepository, RecordedAudio } from '../app/contracts';
import { normalizeVietnamese } from '../domain/kinship';
import {
  MANDATORY_NGOTOC_ATTRIBUTION,
  type ChatMessage,
  type KnowledgeCategory,
  type Member,
  type NgoTocKnowledge,
  type PendingWriteAction,
  type RichCardPayload,
  type SupportVisibility,
} from '../domain/types';
import { uid } from '../lib/utils';

const delay = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const assistantMessage = (text: string, speechText: string, payload: RichCardPayload, toolUsed: string): ChatMessage => ({
  id: uid(),
  sender: 'ASSISTANT',
  text,
  speechText,
  payload,
  toolUsed,
  isSampleAiOutput: true,
  timestampMillis: Date.now(),
});

const textOnly = (): RichCardPayload => ({ uiType: 'TEXT' });

const confirmWrite = (action: PendingWriteAction): RichCardPayload => ({ uiType: 'CONFIRM_WRITE_CARD', action, state: 'PENDING', resultNote: null });

// Các regex làm sạch đầu vào (bản Kotlin dùng Regex("(?i)…") → JS thêm cờ gi)
const RE_CLEAN_WORDS = /tìm|tra cứu|cho hỏi|hỏi về|số điện thoại|sdt|vai vế|xưng hô|của|là ai|ở đâu/gi;
const RE_PUNCT = /[?.,!]/g;
const RE_SPACES = /\s+/g;
const RE_SUPPORT_PHRASES = /tạo yêu cầu hỗ trợ|tạo hỗ trợ|đăng hỗ trợ|cần hỗ trợ|chỉ bô lão|ban trị sự/gi;
const RE_TET_PHRASES = /tạo lịch chúc tết|tạo tuyến chúc tết|thêm lịch chúc tết|tạo lịch tết/gi;
const RE_MEMBER_PHRASES = /thêm thành viên|cập nhật thành viên|thêm con cháu|ghi gia phả/gi;
const RE_PHONE = /0\d{8,10}/;
const RE_LEADING_SEPARATORS = /^[-: ]+/;

export function createLocalAgent(repo: ClanRepository): AiRepository {
  let historyRotationIndex = 0;

  // 4. Tool 1: get_upcoming_memorials(days_ahead)
  const handleUpcomingMemorials = (norm: string, activeMember: Member | null): ChatMessage => {
    const daysAhead = norm.includes('ca nam') || norm.includes('tat ca') || norm.includes('365')
      ? 366
      : norm.includes('thang') || norm.includes('60')
        ? 60
        : 45;
    const upcoming = repo.getUpcomingMemorials(daysAhead, activeMember?.id ?? null);
    if (upcoming.length === 0) {
      const allYear = repo.getUpcomingMemorials(366, activeMember?.id ?? null);
      if (allYear.length === 0) {
        const text = 'Hiện chưa có dữ liệu ngày giỗ nào trong sổ gia phả nội bộ. Ban trị sự có thể thêm mới qua mục Hồ sơ / Quản trị.';
        return assistantMessage(text, text, textOnly(), `get_upcoming_memorials(days_ahead=${daysAhead})`);
      }
      const nearest = allYear[0];
      return assistantMessage(
        `Trong ${daysAhead} ngày tới chưa có ngày giỗ nào. Ngày giỗ gần nhất trong năm là của ${nearest.member.fullName} (${nearest.lunarDateText}, tức ${nearest.solarDateText} Dương lịch):`,
        `Trong ${daysAhead} ngày tới chưa có ngày giỗ. Ngày giỗ gần nhất là của ${nearest.member.fullName}, vào ${nearest.lunarDateText}, nhằm ngày ${nearest.solarDateText} dương lịch.`,
        { uiType: 'MEMORIAL_CARD', memorials: allYear.slice(0, 3) },
        'get_upcoming_memorials(days_ahead=366)',
      );
    }
    const first = upcoming[0];
    const speech = `Có ${upcoming.length} ngày giỗ sắp tới trong ${daysAhead} ngày tới. Gần nhất là ngày giỗ ${first.member.fullName}, ${first.relationLabel}, nhằm ${first.lunarDateText}, tức ngày ${first.solarDateText} dương lịch, còn ${first.daysRemaining} ngày nữa.`;
    return assistantMessage(
      `Tìm thấy ${upcoming.length} ngày giỗ sắp tới (đã tự động quy đổi từ Lịch Âm sang Lịch Dương năm nay):`,
      speech,
      { uiType: 'MEMORIAL_CARD', memorials: upcoming },
      `get_upcoming_memorials(days_ahead=${daysAhead})`,
    );
  };

  // 5. Tool 3: create_or_get_tet_plan(action = GET)
  const handleGetTetPlan = (): ChatMessage => {
    const schedules = repo.getTetSchedules();
    if (schedules.length === 0) {
      const text = 'Hiện chưa có tuyến lịch chúc Tết nào được tạo trong chi họ. Bạn có thể gõ "Tạo lịch chúc Tết sáng Mùng 1" để lập tuyến mới.';
      return assistantMessage(text, text, textOnly(), 'create_or_get_tet_plan(action=GET)');
    }
    const primary = schedules[0];
    const speech = `Lịch chúc Tết gần nhất là ${primary.title}, khởi hành lúc ${primary.startTimeIso}, trưởng đoàn là ${primary.leaderName}, đi qua ${primary.stops.length} điểm đến.`;
    return assistantMessage(
      'Dưới đây là tuyến lịch chúc Tết của chi họ. Bác và anh chị có thể bấm Tham gia, Bận hoặc Chia sẻ sang Zalo:',
      speech,
      { uiType: 'TET_RSVP_CARD', schedule: primary },
      'create_or_get_tet_plan(action=GET)',
    );
  };

  // 6. Tool 4: search_mentors(topic_or_skill)
  const handleSearchMentors = (norm: string): ChatMessage => {
    const topic = extractMentorTopic(norm);
    const mentors = repo.searchMentors(topic);
    if (mentors.length === 0) {
      const text = `Hiện chưa tìm thấy Mentor nào trong chi họ khớp với chủ đề "${topic}". Bạn có thể gõ "Tìm Mentor" để xem tất cả các cô chú, anh chị sẵn sàng hỗ trợ.`;
      return assistantMessage(text, text, textOnly(), `search_mentors(topic_or_skill="${topic}")`);
    }
    const names = mentors.slice(0, 3).map((mentor) => mentor.fullName).join(', ');
    const topicLabel = topic.trim() === '' ? 'Tất cả lĩnh vực' : topic;
    return assistantMessage(
      `Tìm thấy ${mentors.length} Mentor trong chi họ sẵn sàng tư vấn (${topicLabel}):`,
      `Tìm thấy ${mentors.length} người cố vấn trong chi họ, gồm ${names}. Bạn có thể bấm gọi điện hoặc nhắn Zalo ngay trên thẻ.`,
      { uiType: 'MENTOR_LIST_CARD', queryTopic: topicLabel, mentors },
      `search_mentors(topic_or_skill="${topicLabel}")`,
    );
  };

  // 7. Xem danh sách Vòng tròn hỗ trợ (SUPPORT_CARD)
  const handleViewSupportRequests = (isAdminOrElder: boolean): ChatMessage => {
    const requests = repo.getSupportRequests(isAdminOrElder);
    if (requests.length === 0) {
      const text = 'Hiện chưa có yêu cầu nào trong Vòng tròn hỗ trợ mà tài khoản của bạn có quyền xem.';
      return assistantMessage(text, text, textOnly(), `get_support_requests(is_elder=${isAdminOrElder})`);
    }
    const scopeNote = isAdminOrElder
      ? 'Hiển thị đầy đủ cả mục Toàn chi họ và mục riêng Chỉ Bô lão / Ban trị sự:'
      : 'Hiển thị các yêu cầu thuộc phạm vi Toàn chi họ:';
    return assistantMessage(
      `Vòng tròn hỗ trợ chi họ Ngô có ${requests.length} mục. ${scopeNote}`,
      `Vòng tròn hỗ trợ hiện có ${requests.length} yêu cầu. Gần nhất là: ${requests[0].title}.`,
      { uiType: 'SUPPORT_CARD', requests },
      'get_support_requests',
    );
  };

  // 8. Tool 6: search_ngotoc_history(query, category?) — Tầng 1 ngotoc.vn
  const handleSearchHistory = (raw: string, norm: string): ChatMessage => {
    const category: KnowledgeCategory | null = norm.includes('di tich') || norm.includes('den tho') || norm.includes('duong lam')
      ? 'DI_TICH'
      : norm.includes('danh nhan') || norm.includes('ngo si lien')
        ? 'DANH_NHAN'
        : norm.includes('dai pha')
          ? 'DAI_PHA'
          : norm.includes('thong bao')
            ? 'THONG_BAO'
            : null;
    const matches = repo.searchNgoTocHistory(raw, category);
    let picked: NgoTocKnowledge | null = null;
    if (matches.length > 0) {
      if (norm.includes('nghe lich su ho ngo') || norm === 'lich su') {
        // Xoay vòng bài kể chuyện để mỗi lần "Nghe lịch sử họ Ngô" là một bài mới
        picked = matches[historyRotationIndex % matches.length];
        historyRotationIndex++;
      } else {
        picked = matches[0];
      }
    }

    if (picked === null) {
      const text = `Không tìm thấy bài viết công khai nào trên kho tri thức ngotoc.vn khớp với "${raw}". Hệ thống không tự suy diễn thông tin lịch sử.`;
      return assistantMessage(text, text, textOnly(), `search_ngotoc_history(query="${raw}")`);
    }
    const speech = `${picked.title}. ${picked.contentChunk}. Nguồn: Hội đồng Họ Ngô Việt Nam, ngotoc.vn.`;
    return assistantMessage(
      'Trích xuất từ kho tri thức công khai Tầng 1 (ngotoc.vn). Mời bác/anh chị bấm "Nghe kể chuyện" hoặc mở bài gốc:',
      speech,
      { uiType: 'HISTORY_STORY_CARD', knowledge: picked, sourceAttribution: MANDATORY_NGOTOC_ATTRIBUTION },
      `search_ngotoc_history(category=${picked.category})`,
    );
  };

  // 9. Tool 2: find_member_and_relation(query_name, requester_id)
  const handleFindMemberOrFallback = (raw: string, activeMember: Member | null): ChatMessage => {
    const cleanedQuery = raw
      .replace(RE_CLEAN_WORDS, ' ')
      .replace(RE_PUNCT, ' ')
      .replace(RE_SPACES, ' ')
      .trim();
    const searchKey = cleanedQuery.length >= 2 ? cleanedQuery : raw;
    const matches = repo.findMemberAndRelation(searchKey, activeMember?.id ?? null);

    if (matches.length > 0) {
      const best = matches[0];
      const member = best.member;
      const phoneNote = member.phone.trim() !== '' ? `Số điện thoại ${member.phone}.` : 'Chưa lưu số điện thoại.';
      const speech = `${member.fullName}, đời thứ ${member.generation}. Gợi ý xưng hô: ${best.suggestedAddressing}. ${phoneNote}`;
      return assistantMessage(
        `Đã tìm thấy thành viên khớp với "${searchKey}" (tra cứu trên cả họ tên và biệt danh):`,
        speech,
        { uiType: 'MEMBER_CARD', memberWithRelation: best },
        `find_member_and_relation(query_name="${searchKey}")`,
      );
    }

    // Không tìm thấy -> tuyệt đối không bịa đặt!
    const helpMessage = `Chưa tìm thấy thông tin khớp với "${raw}" trong dữ liệu gia phả nội bộ (hệ thống không suy diễn tên, vai vế hay số điện thoại). Bạn có thể thử:\n`
      + '• Hỏi tên hoặc biệt danh: "Chú Ba", "Ông Cuội", "Cô Út", "Cháu Lan"\n'
      + '• Tra ngày giỗ: "Giỗ sắp tới" hoặc "Giỗ cả năm"\n'
      + '• Vòng tròn hỗ trợ: "Xem vòng tròn hỗ trợ" hoặc "Tạo yêu cầu hỗ trợ…"\n'
      + '• Kho lịch sử ngotoc.vn: "Ngô Quyền", "Đường Lâm", "Ngô Sĩ Liên"';
    return assistantMessage(
      helpMessage,
      'Chưa tìm thấy thông tin khớp với yêu cầu trong sổ gia phả. Bạn có thể hỏi tên hoặc biệt danh như Chú Ba, Ông Cuội, hoặc bấm các nút gợi ý nhanh.',
      textOnly(),
      `find_member_and_relation(query_name="${searchKey}")`,
    );
  };

  // 1. Human-in-the-Loop: Tạo yêu cầu Vòng tròn hỗ trợ
  const handleDraftSupportRequest = (raw: string, norm: string, activeMember: Member | null): ChatMessage => {
    const isEldersOnly = norm.includes('bo lao') || norm.includes('ban tri su') || norm.includes('noi bo');
    const visibility: SupportVisibility = isEldersOnly ? 'CORE_ELDERS_ONLY' : 'ALL_CLAN';

    const extractedBody = raw
      .replace(RE_SUPPORT_PHRASES, '')
      .trim()
      .replace(RE_LEADING_SEPARATORS, '');

    const title = extractedBody.length >= 6
      ? extractedBody.slice(0, 72)
      : 'Đề xuất hỗ trợ kết nối việc làm / học tập cho con cháu chi họ';
    const description = extractedBody.length >= 6
      ? extractedBody
      : 'Nhờ các cô chú và anh chị trong chi họ Ngô hỗ trợ kết nối thông tin. Chi tiết sẽ trao đổi trực tiếp qua điện thoại hoặc nhóm Zalo chi họ.';

    const action: PendingWriteAction = {
      kind: 'CreateSupportRequest',
      title,
      description,
      visibility,
      createdBy: activeMember?.id ?? 'm_anh_minh',
      createdByName: activeMember?.fullName ?? 'Ngô Đức Minh',
    };
    return assistantMessage(
      'Tôi đã trích xuất bản nháp yêu cầu Vòng tròn hỗ trợ. Vui lòng kiểm tra kỹ và bấm "Xác nhận lưu" để đăng:',
      `Đã soạn bản nháp yêu cầu hỗ trợ: ${title}. Vui lòng bấm Xác nhận lưu để ghi vào sổ chi họ.`,
      confirmWrite(action),
      'create_support_request (chờ xác nhận)',
    );
  };

  // 3. Human-in-the-Loop: Tạo tuyến chúc Tết mới
  const handleDraftTetSchedule = (raw: string, activeMember: Member | null): ChatMessage => {
    const cleaned = raw
      .replace(RE_TET_PHRASES, '')
      .trim()
      .replace(RE_LEADING_SEPARATORS, '');
    const title = cleaned.length >= 5 ? cleaned.slice(0, 70) : 'Tuyến chúc Tết chiều Mùng 1 (Nhánh Hà Nội)';
    const action: PendingWriteAction = {
      kind: 'CreateTetSchedule',
      title,
      startTimeIso: '14:30 • Chiều Mùng 1 Tết (06/02/2027)',
      stops: ['Nhà Cô Út (Cầu Giấy)', 'Nhà Anh Minh (Thanh Xuân)', 'Gặp mặt đầu xuân'],
      leaderName: activeMember?.fullName ?? 'Ngô Đức Minh',
    };
    return assistantMessage(
      'Đã lập bản nháp tuyến lịch chúc Tết mới. Vui lòng bấm "Xác nhận lưu" để lưu vào lịch chi họ:',
      `Đã soạn bản nháp lịch chúc Tết: ${title}. Vui lòng kiểm tra và bấm Xác nhận lưu.`,
      confirmWrite(action),
      'create_or_get_tet_plan(action=CREATE, chờ xác nhận)',
    );
  };

  // 2. Human-in-the-Loop: Thêm / cập nhật thành viên gia phả
  const handleDraftUpsertMember = (raw: string, activeMember: Member | null): ChatMessage => {
    const cleaned = raw
      .replace(RE_MEMBER_PHRASES, '')
      .trim()
      .replace(RE_LEADING_SEPARATORS, '');
    const phoneMatch = RE_PHONE.exec(cleaned)?.[0] ?? '';
    const withoutPhone = phoneMatch !== '' ? cleaned.replaceAll(phoneMatch, '') : cleaned;
    const guessedName = (() => {
      const first = withoutPhone.split(/,|-|sdt|SĐT|đời/)[0]?.trim() ?? '';
      return first.length >= 3 ? first : 'Ngô Gia Huy';
    })();
    const lastSpace = guessedName.lastIndexOf(' ');
    const aliasTarget = lastSpace >= 0 ? guessedName.slice(lastSpace + 1) : guessedName;
    const nextGen = Math.min(10, Math.max(1, (activeMember?.generation ?? 4) + 1));
    const action: PendingWriteAction = {
      kind: 'UpsertMember',
      existingMemberId: null,
      fullName: guessedName,
      aliases: [`Cháu ${aliasTarget}`],
      generation: nextGen,
      phone: phoneMatch,
      location: activeMember?.location ?? 'Hà Nội',
      occupation: 'Thành viên chi họ Ngô',
      isDeceased: false,
      memorialInfo: null,
    };
    return assistantMessage(
      'AI đã trích xuất thông tin thành viên cần lưu vào gia phả. Để bảo đảm độ chính xác, vui lòng kiểm tra và bấm "Xác nhận lưu":',
      `Đã trích xuất thông tin thành viên ${guessedName}, đời thứ ${nextGen}. Vui lòng bấm Xác nhận lưu để ghi vào sổ gia phả.`,
      confirmWrite(action),
      'upsert_member (Human-in-the-Loop)',
    );
  };

  return {
    isCloudGeminiConnected: false,
    async processTextQuery(userText: string, ctx: AgentContext): Promise<ChatMessage> {
      // Mô phỏng độ trễ ngắn tự nhiên để người dùng thấy phản hồi đang xử lý
      await delay(280);
      const trimmed = userText.trim();
      const norm = normalizeVietnamese(trimmed);

      // 1. Human-in-the-Loop: Tạo yêu cầu Vòng tròn hỗ trợ
      if (norm.includes('tao ho tro') || norm.includes('tao yeu cau ho tro') || norm.includes('dang ho tro') || norm.includes('can ho tro')) {
        return handleDraftSupportRequest(trimmed, norm, ctx.activeMember);
      }
      // 2. Human-in-the-Loop: Thêm / cập nhật thành viên gia phả
      if (norm.includes('them thanh vien') || norm.includes('cap nhat thanh vien') || norm.includes('them con chau') || norm.includes('ghi gia pha')) {
        return handleDraftUpsertMember(trimmed, ctx.activeMember);
      }
      // 3. Human-in-the-Loop: Tạo tuyến chúc Tết mới
      if (norm.includes('tao lich tet') || norm.includes('tao lich chuc tet') || norm.includes('tao tuyen chuc tet') || norm.includes('them lich chuc tet')) {
        return handleDraftTetSchedule(trimmed, ctx.activeMember);
      }
      // 4. Tool 1: get_upcoming_memorials(days_ahead)
      if (norm.includes('gio') || norm.includes('ngay ky') || norm.includes('mo phan') || norm.includes('cung gio')) {
        return handleUpcomingMemorials(norm, ctx.activeMember);
      }
      // 5. Tool 3: create_or_get_tet_plan(action = GET)
      if (norm.includes('chuc tet') || norm.includes('lich tet') || norm.includes('mung 1') || norm.includes('mung 2')) {
        return handleGetTetPlan();
      }
      // 6. Tool 4: search_mentors(topic_or_skill)
      if (
        norm.includes('mentor') || norm.includes('tu van') || norm.includes('chuyen mon') || norm.includes('huong nghiep')
        || (!norm.includes('so dien thoai') && !norm.includes('sdt') && !norm.includes('vai ve') && !norm.includes('la ai')
          && (norm.includes('xay dung') || norm.includes('ke toan') || norm.includes('y te') || norm.includes('cong nghe')))
      ) {
        return handleSearchMentors(norm);
      }
      // 7. Xem danh sách Vòng tròn hỗ trợ (SUPPORT_CARD)
      if (norm.includes('vong tron ho tro') || norm.includes('ho tro') || norm.includes('tu sua')) {
        return handleViewSupportRequests(ctx.isAdminOrElder);
      }
      // 8. Tool 6: search_ngotoc_history(query, category?) — Tầng 1 ngotoc.vn
      if (
        norm.includes('lich su') || norm.includes('ngo quyen') || norm.includes('bach dang') || norm.includes('duong lam')
        || norm.includes('ngo si lien') || norm.includes('dai pha') || norm.includes('danh nhan') || norm.includes('di tich')
        || norm.includes('ngotoc') || norm.includes('thong bao')
      ) {
        return handleSearchHistory(trimmed, norm);
      }
      // 9. Tool 2: find_member_and_relation(query_name, requester_id)
      return handleFindMemberOrFallback(trimmed, ctx.activeMember);
    },
    async processVoiceAudio(audio: RecordedAudio, _ctx: AgentContext): Promise<ChatMessage> {
      await delay(300);
      const sizeKb = Math.max(1, Math.trunc(audio.sizeBytes / 1024));
      const formattedSec = (audio.durationMillis / 1000.0).toFixed(1);

      // Luôn trung thực: không bịa nội dung phiên âm khi chưa có Gemini Audio qua Firebase AI Logic
      const noticeText = `Đã ghi âm tệp giọng nói .m4a (${formattedSec}s • ${sizeKb} KB). `
        + 'Tính năng nghe hiểu giọng nói địa phương trực tiếp bằng Gemini yêu cầu bật Firebase AI Logic. '
        + 'Trong chế độ AI mẫu cục bộ, mời bác/anh chị chọn 1 trong 4 nút gợi ý nhanh hoặc gõ câu hỏi (ví dụ: "Tìm Chú Ba", "Giỗ sắp tới", "Tạo yêu cầu hỗ trợ…").';
      return {
        id: uid(),
        sender: 'ASSISTANT',
        text: noticeText,
        speechText: `Đã ghi âm tệp giọng nói dài ${formattedSec} giây. Để trợ lý Gemini nghe hiểu trực tiếp tệp âm thanh, vui lòng bật Firebase AI Logic. Hiện bạn có thể chọn các nút gợi ý nhanh ở bên dưới.`,
        payload: textOnly(),
        toolUsed: 'voice_m4a_capture (chờ Firebase AI Logic)',
        isSampleAiOutput: true,
        timestampMillis: Date.now(),
      };
    },
  };
}

/** 5 nhánh suy ra chủ đề Mentor từ câu hỏi (dùng chuỗi đã chuẩn hóa không dấu). */
function extractMentorTopic(norm: string): string {
  if (norm.includes('xay dung') || norm.includes('dat dai')) return 'Xây dựng';
  if (norm.includes('ke toan') || norm.includes('thue') || norm.includes('tai chinh')) return 'Kế toán';
  if (norm.includes('y te') || norm.includes('bac si') || norm.includes('suc khoe')) return 'Y tế';
  if (norm.includes('cong nghe') || norm.includes('lap trinh') || norm.includes('it')) return 'Công nghệ thông tin';
  if (norm.includes('nong nghiep') || norm.includes('gia pha')) return 'Nông nghiệp';
  return '';
}
