/**
 * Triển khai Gemini AI trực tuyến qua Firebase AI Logic — port của FirebaseGeminiAiRepository.kt (bản JS @firebase/ai).
 * - Function Calling (Tools) truy vấn trực tiếp ClanRepository thật (chống bịa đặt).
 * - Khi mất mạng / chưa cấu hình Firebase: tự động fallback an toàn sang localAgent (AI mẫu cục bộ).
 * Firebase CHỈ được nạp động trong try/catch: thiếu cấu hình thì ứng dụng vẫn chạy cục bộ 100%.
 */
import type { FirebaseApp } from 'firebase/app';
import type { FunctionDeclaration, ObjectSchemaRequest, Part, SchemaRequest } from 'firebase/ai';
import type { AgentContext, AiRepository, AiUsageLimiter, ClanRepository, RecordedAudio } from '../app/contracts';
import {
  KNOWLEDGE_CATEGORIES,
  MANDATORY_NGOTOC_ATTRIBUTION,
  type ChatMessage,
  type KnowledgeCategory,
  type MemorialInfo,
  type PendingWriteAction,
  type RichCardPayload,
  type SupportVisibility,
} from '../domain/types';
import { uid } from '../lib/utils';
import { createLocalAgent } from './localAgent';
import { createInMemoryQuotaGuard } from './quotaGuard';
import type { GeminiChatLike, GeminiPartLike } from './voiceContribution';

/** Đặc tả System Prompt — nguyên văn NgoTocAgentContract.SYSTEM_PROMPT (AiRepository.kt). */
export const SYSTEM_PROMPT = `Bạn là Trợ lý Gia phả & Lịch sử Họ Ngô (Ngô Tộc AI), nói tiếng Việt trang trọng, ấm áp, dễ hiểu với người lớn tuổi.
QUY TẮC BẮT BUỘC:
1. Chống bịa đặt dữ liệu: Tuyệt đối không tự bịa ngày giỗ, vai vế, số điện thoại hay tọa độ mộ. Luôn gọi đúng Tool để lấy dữ liệu thật; nếu không có dữ liệu thì trả lời rõ là chưa tìm thấy.
2. Human-in-the-Loop: Mọi thao tác thêm/sửa thành viên, tạo lịch chúc Tết mới hoặc tạo yêu cầu hỗ trợ bắt buộc trả về ui_type = CONFIRM_WRITE_CARD và chỉ ghi cơ sở dữ liệu khi người dùng bấm Xác nhận lưu.
3. Chuẩn hóa Lịch Âm & Biệt danh: Luôn đọc ngày giỗ Âm lịch kèm ngày Dương lịch năm nay đã quy đổi; tìm kiếm thành viên theo cả họ tên và biệt danh (aliases).
4. Bản quyền ngotoc.vn: Mọi HISTORY_STORY_CARD bắt buộc giữ nguyên dòng "Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)" và URL gốc. Tách biệt dữ liệu Tầng 1 (công khai) và Tầng 2 (nội bộ chi họ).`;

/** Danh sách công cụ chuẩn — nguyên văn NgoTocAgentContract.TOOL_NAMES. */
export const TOOL_NAMES: readonly string[] = [
  'get_upcoming_memorials(days_ahead)',
  'find_member_and_relation(query_name, requester_id)',
  'create_or_get_tet_plan(action, details)',
  'search_mentors(topic_or_skill)',
  'create_support_request(title, description, visibility)',
  'search_ngotoc_history(query, category?)',
];

export const DEFAULT_PRIMARY_MODEL = 'gemini-3.8-flash';
export const DEFAULT_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

export const TOOL_UPCOMING_MEMORIALS = 'get_upcoming_memorials';
export const TOOL_FIND_MEMBER = 'find_member_and_relation';
export const TOOL_TET_PLAN = 'create_or_get_tet_plan';
export const TOOL_SEARCH_MENTORS = 'search_mentors';
export const TOOL_CREATE_SUPPORT = 'create_support_request';
export const TOOL_VIEW_SUPPORT = 'get_support_requests';
export const TOOL_SEARCH_HISTORY = 'search_ngotoc_history';
export const TOOL_DRAFT_UPSERT_MEMBER = 'draft_upsert_member';

// ───────────────────────── Kiểu dùng chung cho chat Gemini (thân thiện với test) ─────────────────────────

export type GeminiReply = { text?: string; functionCalls?: { name: string; args: Record<string, unknown> }[] };
export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { functionResponse: { name: string; response: Record<string, unknown> } };
export type GeminiChat = { sendMessage(input: string | GeminiPart[]): Promise<GeminiReply> };
export type GeminiChatFactory = (model: string, systemPrompt: string) => Promise<GeminiChat>;

export interface GeminiAgentOptions {
  quota?: AiUsageLimiter;
  chatFactory?: GeminiChatFactory;
  primaryModel?: string;
  fallbackModel?: string;
}

// ───────────────────────── 8 Function Declarations (JSON Schema chuẩn REST) ─────────────────────────

const strSchema = (description: string): SchemaRequest => ({ type: 'string', description });
const intSchema = (description: string): SchemaRequest => ({ type: 'integer', description });
const boolSchema = (description: string): SchemaRequest => ({ type: 'boolean', description });
const strArraySchema = (itemDescription: string, description: string): SchemaRequest => ({
  type: 'array',
  description,
  items: strSchema(itemDescription),
});

/** Port của FirebaseGeminiAiRepository.buildToolDeclarations() — đủ 8 tool đúng tên Kotlin. */
export function buildToolDeclarations(): FunctionDeclaration[] {
  const decl = (name: string, description: string, properties?: Record<string, SchemaRequest>): FunctionDeclaration =>
    properties === undefined
      ? { name, description }
      : { name, description, parameters: { type: 'object', properties } as ObjectSchemaRequest };

  return [
    decl(TOOL_UPCOMING_MEMORIALS, 'Tra cứu các ngày giỗ sắp tới (quy đổi Âm lịch sang Dương lịch năm nay).', {
      days_ahead: intSchema('Số ngày cần tra cứu phía trước (mặc định 45, cả năm dùng 366).'),
    }),
    decl(TOOL_FIND_MEMBER, 'Tìm thành viên trong chi họ theo họ tên hoặc biệt danh (như Chú Ba, Ông Cuội, Cháu Lan) và tính cách xưng hô, SĐT.', {
      query_name: strSchema('Họ tên hoặc biệt danh thành viên cần tìm.'),
    }),
    decl(TOOL_TET_PLAN, 'Xem danh sách lịch chúc Tết chi họ (GET) hoặc lập bản nháp tuyến chúc Tết mới (CREATE).', {
      action: strSchema('GET hoặc CREATE.'),
      title: strSchema('Tiêu đề tuyến chúc Tết nếu CREATE.'),
      start_time: strSchema('Thời gian dự kiến nếu CREATE.'),
      stops: strArraySchema('Điểm dừng', 'Danh sách điểm đến nếu CREATE.'),
    }),
    decl(TOOL_SEARCH_MENTORS, 'Tìm cô chú, anh chị Mentor trong chi họ theo ngành nghề hoặc kỹ năng (Xây dựng, Kế toán, Y tế, Công nghệ...).', {
      topic_or_skill: strSchema('Chủ đề hoặc ngành nghề cần tìm, để trống nếu xem tất cả.'),
    }),
    decl(TOOL_CREATE_SUPPORT, 'Soạn bản nháp yêu cầu Vòng tròn hỗ trợ (trả về thẻ xác nhận trước khi lưu).', {
      title: strSchema('Tiêu đề ngắn gọn của yêu cầu hỗ trợ.'),
      description: strSchema('Nội dung chi tiết cần hỗ trợ.'),
      visibility: strSchema('ALL_CLAN (toàn chi họ) hoặc CORE_ELDERS_ONLY (chỉ bô lão/ban trị sự).'),
    }),
    decl(TOOL_VIEW_SUPPORT, 'Xem danh sách các yêu cầu đang có trong Vòng tròn hỗ trợ của chi họ.'),
    decl(TOOL_SEARCH_HISTORY, 'Tra cứu kho tri thức công khai Tầng 1 từ ngotoc.vn (Lịch sử Họ Ngô, Đại phả, Danh nhân, Di tích, Thông báo).', {
      query: strSchema('Từ khóa lịch sử cần tìm (ví dụ: Ngô Quyền, Đường Lâm, Ngô Sĩ Liên).'),
      category: strSchema('Tùy chọn: LICH_SU, DAI_PHA, DANH_NHAN, DI_TICH, THONG_BAO.'),
    }),
    decl(TOOL_DRAFT_UPSERT_MEMBER, 'Soạn bản nháp thêm mới hoặc cập nhật thành viên gia phả (bắt buộc qua xác nhận Human-in-the-Loop).', {
      full_name: strSchema('Họ và tên đầy đủ.'),
      aliases: strArraySchema('Biệt danh', 'Tên thường gọi hoặc biệt danh.'),
      generation: intSchema('Đời thứ (1..12).'),
      phone: strSchema('Số điện thoại nếu có.'),
      location: strSchema('Nơi sinh sống.'),
      occupation: strSchema('Nghề nghiệp.'),
      is_deceased: boolSchema('Có phải người đã khuất không.'),
      lunar_day: intSchema('Ngày giỗ Âm lịch (1..30) nếu đã khuất.'),
      lunar_month: intSchema('Tháng giỗ Âm lịch (1..12) nếu đã khuất.'),
    }),
  ];
}

// ───────────────────────── Chat factory mặc định (nạp động Firebase AI Logic) ─────────────────────────

let configuredApp: FirebaseApp | null = null;

/** Controller gọi sau khi khởi tạo FirebaseApp; truyền null để tắt hẳn nhánh Gemini Cloud. */
export function configureGemini(app: FirebaseApp | null): void {
  configuredApp = app;
}

/** Đọc bản replies từ SDK (v3.x `text`/`functionCalls` là hàm; phòng cả dạng getter của bản cũ). */
const readReply = (response: unknown): GeminiReply => {
  const r = response as { text?: unknown; functionCalls?: unknown };
  let text: string | undefined;
  try {
    text = typeof r.text === 'function' ? (r.text as () => string)() : typeof r.text === 'string' ? r.text : undefined;
  } catch {
    text = undefined;
  }
  let calls: unknown;
  try {
    calls = typeof r.functionCalls === 'function' ? (r.functionCalls as () => unknown)() : r.functionCalls;
  } catch {
    calls = undefined;
  }
  const functionCalls = Array.isArray(calls)
    ? calls.flatMap((call) => {
      if (typeof call !== 'object' || call === null) return [];
      const { name, args } = call as { name: unknown; args: unknown };
      if (typeof name !== 'string') return [];
      const safeArgs = typeof args === 'object' && args !== null ? args : {};
      return [{ name, args: safeArgs as Record<string, unknown> }];
    })
    : [];
  return { text, functionCalls };
};

const toSdkPart = (part: GeminiPart): Part => {
  if ('text' in part) return { type: 'text', text: part.text };
  if ('inlineData' in part) return { type: 'inlineData', inlineData: { mimeType: part.inlineData.mimeType, data: part.inlineData.data } };
  return { type: 'functionResponse', functionResponse: { name: part.functionResponse.name, response: part.functionResponse.response } };
};

const defaultChatFactory: GeminiChatFactory = async (model, systemPrompt) => {
  const app = configuredApp;
  if (!app) throw new Error('Firebase AI Logic chưa cấu hình');
  const aiModule = await import('firebase/ai');
  const ai = aiModule.getAI(app, { backend: new aiModule.GoogleAIBackend() });
  const generativeModel = aiModule.getGenerativeModel(ai, {
    model,
    tools: [{ functionDeclarations: buildToolDeclarations() }],
    systemInstruction: systemPrompt,
  });
  const session = generativeModel.startChat();
  return {
    async sendMessage(input) {
      const request = typeof input === 'string' ? input : input.map(toSdkPart);
      return readReply(await session.sendMessage(request));
    },
  };
};

/**
 * Factory chat Gemini "độc lập" cho bot đóng góp giọng nói (tab Đóng góp):
 * không tools, không đụng phiên chat của Trợ lý — chỉ gửi audio + system prompt, chờ JSON.
 */
export function createStandaloneVoiceChatFactory(): (systemPrompt: string) => Promise<GeminiChatLike> {
  return async (systemPrompt) => {
    const app = configuredApp;
    if (!app) throw new Error('Firebase AI Logic chưa cấu hình');
    const aiModule = await import('firebase/ai');
    const ai = aiModule.getAI(app, { backend: new aiModule.GoogleAIBackend() });
    const generativeModel = aiModule.getGenerativeModel(ai, {
      model: DEFAULT_PRIMARY_MODEL,
      systemInstruction: systemPrompt,
    });
    const session = generativeModel.startChat();
    return {
      async sendMessage(input) {
        const parts: GeminiPartLike[] = typeof input === 'string' ? [{ text: input }] : input;
        const request = parts.map((part) => toSdkPart(part.inlineData ? { inlineData: part.inlineData } : { text: part.text ?? '' }));
        return readReply(await session.sendMessage(request));
      },
    };
  };
}

// ───────────────────────── Tạo agent Gemini ─────────────────────────

interface ToolExecutionOutcome {
  payload: RichCardPayload;
  defaultLeadText: string;
  defaultSpeechText: string;
  toolLabel: string;
  resultJson: Record<string, unknown>;
}

type ToolArgs = Record<string, unknown>;

// Parser args an toàn — tương đương argString/argInt/argBool/argStringList của Kotlin
const argString = (args: ToolArgs, key: string): string | undefined => {
  const value = args[key];
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
};
const argInt = (args: ToolArgs, key: string): number | undefined => {
  const value = args[key];
  if (typeof value === 'number') return Number.isFinite(value) ? Math.trunc(value) : undefined;
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return Number(value);
  return undefined;
};
const argBool = (args: ToolArgs, key: string): boolean | undefined =>
  typeof args[key] === 'boolean' ? (args[key] as boolean) : undefined;
const argStringList = (args: ToolArgs, key: string): string[] =>
  Array.isArray(args[key]) ? (args[key] as unknown[]).filter((item): item is string => typeof item === 'string') : [];

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const nonBlank = (value: string | undefined, fallback: string): string =>
  value !== undefined && value.trim() !== '' ? value : fallback;

const geminiMessage = (text: string, speechText: string, payload: RichCardPayload, toolUsed: string): ChatMessage => ({
  id: uid(),
  sender: 'ASSISTANT',
  text,
  speechText,
  payload,
  toolUsed,
  isSampleAiOutput: false,
  timestampMillis: Date.now(),
});

/** Blob ghi âm → chuỗi base64 (rỗng nếu thất bại, mô phỏng audioBytes.isEmpty() của Kotlin). */
const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? '').split(',')[1] ?? '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    } catch {
      resolve('');
    }
  });

export function createGeminiAgent(repo: ClanRepository, opts?: GeminiAgentOptions): AiRepository {
  const fallback = createLocalAgent(repo);
  const quota = opts?.quota ?? createInMemoryQuotaGuard();
  const chatFactory = opts?.chatFactory ?? defaultChatFactory;
  const primaryModel = opts?.primaryModel ?? import.meta.env.VITE_GEMINI_MODEL ?? DEFAULT_PRIMARY_MODEL;
  const fallbackModel = opts?.fallbackModel ?? import.meta.env.VITE_GEMINI_FALLBACK_MODEL ?? DEFAULT_FALLBACK_MODEL;

  const buildContextPrompt = (ctx: AgentContext): string => {
    const memberLabel = ctx.activeMember
      ? `${ctx.activeMember.fullName} (id=${ctx.activeMember.id}, đời ${ctx.activeMember.generation})`
      : 'Chưa chọn hồ sơ';
    return `Ngữ cảnh người đang hỏi: ${memberLabel}; Quyền Bô lão/Ban trị sự: ${ctx.isAdminOrElder}.`;
  };

  // Thực thi 8 tool trên ClanRepository thật — giữ nguyên defaultLeadText/defaultSpeechText/resultJson/toolLabel của Kotlin
  const executeToolCall = (call: { name: string; args: ToolArgs }, ctx: AgentContext): ToolExecutionOutcome => {
    switch (call.name) {
      case TOOL_UPCOMING_MEMORIALS: {
        const argDays = argInt(call.args, 'days_ahead');
        const days = argDays !== undefined ? clamp(argDays, 1, 366) : 45;
        const items = repo.getUpcomingMemorials(days, ctx.activeMember?.id ?? null);
        if (items.length === 0) {
          const fallbackYear = repo.getUpcomingMemorials(366, ctx.activeMember?.id ?? null);
          if (fallbackYear.length === 0) {
            return {
              payload: { uiType: 'TEXT' },
              defaultLeadText: 'Hiện chưa có dữ liệu ngày giỗ nào trong sổ gia phả.',
              defaultSpeechText: 'Hiện chưa có dữ liệu ngày giỗ nào trong sổ gia phả.',
              toolLabel: `${TOOL_UPCOMING_MEMORIALS}(days_ahead=${days})`,
              resultJson: { count: 0 },
            };
          }
          const nearest = fallbackYear[0];
          return {
            payload: { uiType: 'MEMORIAL_CARD', memorials: fallbackYear.slice(0, 3) },
            defaultLeadText: `Trong ${days} ngày tới chưa có ngày giỗ. Gần nhất trong năm là giỗ ${nearest.member.fullName} (${nearest.lunarDateText}, tức ${nearest.solarDateText}):`,
            defaultSpeechText: `Trong ${days} ngày tới chưa có ngày giỗ. Gần nhất là ngày giỗ ${nearest.member.fullName}, nhằm ${nearest.lunarDateText}, tức ${nearest.solarDateText} dương lịch.`,
            toolLabel: `${TOOL_UPCOMING_MEMORIALS}(days_ahead=366)`,
            resultJson: {
              count: fallbackYear.length,
              nearest_name: nearest.member.fullName,
              lunar_date: nearest.lunarDateText,
              solar_date: nearest.solarDateText,
              days_remaining: nearest.daysRemaining,
            },
          };
        }
        const first = items[0];
        return {
          payload: { uiType: 'MEMORIAL_CARD', memorials: items },
          defaultLeadText: `Tìm thấy ${items.length} ngày giỗ sắp tới (đã tự động quy đổi Âm – Dương lịch):`,
          defaultSpeechText: `Có ${items.length} ngày giỗ sắp tới. Gần nhất là giỗ ${first.member.fullName}, ${first.relationLabel}, nhằm ${first.lunarDateText}, tức ${first.solarDateText} dương lịch, còn ${first.daysRemaining} ngày nữa.`,
          toolLabel: `${TOOL_UPCOMING_MEMORIALS}(days_ahead=${days})`,
          resultJson: {
            count: items.length,
            nearest_name: first.member.fullName,
            lunar_date: first.lunarDateText,
            solar_date: first.solarDateText,
            days_remaining: first.daysRemaining,
          },
        };
      }

      case TOOL_FIND_MEMBER: {
        const queryName = argString(call.args, 'query_name') ?? '';
        const matches = repo.findMemberAndRelation(queryName, ctx.activeMember?.id ?? null);
        if (matches.length === 0) {
          return {
            payload: { uiType: 'TEXT' },
            defaultLeadText: `Chưa tìm thấy thành viên nào khớp với "${queryName}" trong dữ liệu gia phả nội bộ.`,
            defaultSpeechText: `Chưa tìm thấy thành viên nào khớp với ${queryName} trong sổ gia phả.`,
            toolLabel: `${TOOL_FIND_MEMBER}(query_name="${queryName}")`,
            resultJson: { found: false, query: queryName },
          };
        }
        const best = matches[0];
        const m = best.member;
        const phoneSpeech = m.phone.trim() !== '' ? `Số điện thoại ${m.phone}.` : 'Chưa lưu số điện thoại.';
        return {
          payload: { uiType: 'MEMBER_CARD', memberWithRelation: best },
          defaultLeadText: `Đã tìm thấy thông tin của ${m.fullName} (đời thứ ${m.generation}):`,
          defaultSpeechText: `${m.fullName}, đời thứ ${m.generation}. Cách xưng hô: ${best.suggestedAddressing}. ${phoneSpeech}`,
          toolLabel: `${TOOL_FIND_MEMBER}(query_name="${queryName}")`,
          resultJson: {
            found: true,
            full_name: m.fullName,
            generation: m.generation,
            addressing: best.suggestedAddressing,
            phone: m.phone,
            location: m.location,
            occupation: m.occupation,
          },
        };
      }

      case TOOL_TET_PLAN: {
        const action = (argString(call.args, 'action') ?? 'GET').toUpperCase();
        if (action === 'CREATE') {
          const title = nonBlank(argString(call.args, 'title'), 'Tuyến chúc Tết đầu xuân');
          const startTime = nonBlank(argString(call.args, 'start_time'), '08:00 • Sáng Mùng 1 Tết');
          const stops = argStringList(call.args, 'stops');
          const draft: PendingWriteAction = {
            kind: 'CreateTetSchedule',
            title,
            startTimeIso: startTime,
            stops: stops.length > 0 ? stops : ['Từ đường Chi họ Ngô', 'Nhà các bậc cao niên'],
            leaderName: ctx.activeMember?.fullName ?? 'Ngô Đức Minh',
          };
          return {
            payload: { uiType: 'CONFIRM_WRITE_CARD', action: draft, state: 'PENDING', resultNote: null },
            defaultLeadText: 'Đã soạn bản nháp tuyến lịch chúc Tết mới. Vui lòng kiểm tra và bấm "Xác nhận lưu":',
            defaultSpeechText: `Đã lập bản nháp tuyến lịch chúc Tết ${title}. Vui lòng bấm Xác nhận lưu.`,
            toolLabel: `${TOOL_TET_PLAN}(action=CREATE)`,
            resultJson: { status: 'PENDING_CONFIRMATION', title },
          };
        }
        const schedules = repo.getTetSchedules();
        if (schedules.length === 0) {
          return {
            payload: { uiType: 'TEXT' },
            defaultLeadText: 'Hiện chưa có tuyến lịch chúc Tết nào trong chi họ.',
            defaultSpeechText: 'Hiện chưa có tuyến lịch chúc Tết nào.',
            toolLabel: `${TOOL_TET_PLAN}(action=GET)`,
            resultJson: { count: 0 },
          };
        }
        const first = schedules[0];
        return {
          payload: { uiType: 'TET_RSVP_CARD', schedule: first },
          defaultLeadText: 'Dưới đây là lịch chúc Tết của chi họ. Bác và anh chị có thể bấm Tham gia hoặc Bận:',
          defaultSpeechText: `Lịch chúc Tết gần nhất là ${first.title}, khởi hành lúc ${first.startTimeIso}, trưởng đoàn là ${first.leaderName}.`,
          toolLabel: `${TOOL_TET_PLAN}(action=GET)`,
          resultJson: { count: schedules.length, title: first.title, start_time: first.startTimeIso, stops_count: first.stops.length },
        };
      }

      case TOOL_SEARCH_MENTORS: {
        const topic = argString(call.args, 'topic_or_skill') ?? '';
        const mentors = repo.searchMentors(topic);
        if (mentors.length === 0) {
          return {
            payload: { uiType: 'TEXT' },
            defaultLeadText: `Hiện chưa có Mentor nào khớp với chủ đề "${topic}".`,
            defaultSpeechText: `Hiện chưa tìm thấy người cố vấn khớp với chủ đề ${topic}.`,
            toolLabel: `${TOOL_SEARCH_MENTORS}(topic="${topic}")`,
            resultJson: { count: 0 },
          };
        }
        const label = topic.trim() === '' ? 'Tất cả lĩnh vực' : topic;
        return {
          payload: { uiType: 'MENTOR_LIST_CARD', queryTopic: label, mentors },
          defaultLeadText: `Tìm thấy ${mentors.length} Mentor trong chi họ (${label}):`,
          defaultSpeechText: `Tìm thấy ${mentors.length} người cố vấn trong chi họ, gồm ${mentors.slice(0, 3).map((mentor) => mentor.fullName).join(', ')}.`,
          toolLabel: `${TOOL_SEARCH_MENTORS}(topic="${label}")`,
          resultJson: { count: mentors.length, names: mentors.map((mentor) => mentor.fullName).join(', ') },
        };
      }

      case TOOL_CREATE_SUPPORT: {
        const title = nonBlank(argString(call.args, 'title'), 'Yêu cầu hỗ trợ trong chi họ');
        const desc = nonBlank(argString(call.args, 'description'), title);
        const visStr = argString(call.args, 'visibility')?.toUpperCase();
        const visibility: SupportVisibility = visStr === 'CORE_ELDERS_ONLY' ? 'CORE_ELDERS_ONLY' : 'ALL_CLAN';
        const draft: PendingWriteAction = {
          kind: 'CreateSupportRequest',
          title,
          description: desc,
          visibility,
          createdBy: ctx.activeMember?.id ?? 'm_anh_minh',
          createdByName: ctx.activeMember?.fullName ?? 'Thành viên chi họ',
        };
        return {
          payload: { uiType: 'CONFIRM_WRITE_CARD', action: draft, state: 'PENDING', resultNote: null },
          defaultLeadText: 'Tôi đã chuẩn bị bản nháp Vòng tròn hỗ trợ. Vui lòng kiểm tra và bấm "Xác nhận lưu":',
          defaultSpeechText: `Đã soạn bản nháp yêu cầu hỗ trợ ${title}. Vui lòng bấm Xác nhận lưu.`,
          toolLabel: `${TOOL_CREATE_SUPPORT}(visibility=${visibility})`,
          resultJson: { status: 'PENDING_CONFIRMATION', title },
        };
      }

      case TOOL_VIEW_SUPPORT: {
        const list = repo.getSupportRequests(ctx.isAdminOrElder);
        if (list.length === 0) {
          return {
            payload: { uiType: 'TEXT' },
            defaultLeadText: 'Hiện chưa có yêu cầu hỗ trợ nào thuộc phạm vi xem của tài khoản này.',
            defaultSpeechText: 'Hiện chưa có yêu cầu hỗ trợ nào.',
            toolLabel: `${TOOL_VIEW_SUPPORT}(elder=${ctx.isAdminOrElder})`,
            resultJson: { count: 0 },
          };
        }
        return {
          payload: { uiType: 'SUPPORT_CARD', requests: list },
          defaultLeadText: `Vòng tròn hỗ trợ chi họ hiện có ${list.length} mục:`,
          defaultSpeechText: `Vòng tròn hỗ trợ hiện có ${list.length} yêu cầu. Gần nhất là ${list[0].title}.`,
          toolLabel: `${TOOL_VIEW_SUPPORT}(elder=${ctx.isAdminOrElder})`,
          resultJson: { count: list.length },
        };
      }

      case TOOL_SEARCH_HISTORY: {
        const query = argString(call.args, 'query') ?? '';
        const catStr = argString(call.args, 'category')?.toUpperCase();
        const category: KnowledgeCategory | null = KNOWLEDGE_CATEGORIES.find((item) => item === catStr) ?? null;
        const matches = repo.searchNgoTocHistory(query, category);
        const picked = matches.length > 0 ? matches[0] : null;
        if (picked === null) {
          return {
            payload: { uiType: 'TEXT' },
            defaultLeadText: `Không tìm thấy bài viết công khai nào trên kho tri thức ngotoc.vn khớp với "${query}".`,
            defaultSpeechText: `Không tìm thấy bài viết lịch sử nào khớp với ${query}.`,
            toolLabel: `${TOOL_SEARCH_HISTORY}(query="${query}")`,
            resultJson: { found: false },
          };
        }
        return {
          payload: { uiType: 'HISTORY_STORY_CARD', knowledge: picked, sourceAttribution: MANDATORY_NGOTOC_ATTRIBUTION },
          defaultLeadText: 'Trích xuất từ kho tri thức công khai Tầng 1 (ngotoc.vn):',
          defaultSpeechText: `${picked.title}. ${picked.contentChunk}. Nguồn: Hội đồng Họ Ngô Việt Nam, ngotoc.vn.`,
          toolLabel: `${TOOL_SEARCH_HISTORY}(category=${picked.category})`,
          resultJson: {
            found: true,
            title: picked.title,
            summary: picked.contentChunk,
            source_url: picked.sourceUrl,
            attribution: MANDATORY_NGOTOC_ATTRIBUTION,
          },
        };
      }

      case TOOL_DRAFT_UPSERT_MEMBER: {
        const fullName = nonBlank(argString(call.args, 'full_name'), 'Thành viên mới');
        const argGen = argInt(call.args, 'generation');
        const generation = argGen !== undefined ? clamp(argGen, 1, 12) : clamp((ctx.activeMember?.generation ?? 4) + 1, 1, 12);
        const phone = argString(call.args, 'phone') ?? '';
        const location = argString(call.args, 'location') ?? (ctx.activeMember?.location ?? 'Hà Nội');
        const occupation = argString(call.args, 'occupation') ?? 'Thành viên chi họ Ngô';
        const aliases = argStringList(call.args, 'aliases');
        const isDeceased = argBool(call.args, 'is_deceased') ?? false;
        const lunarDay = argInt(call.args, 'lunar_day');
        const lunarMonth = argInt(call.args, 'lunar_month');
        const memorial: MemorialInfo | null = isDeceased && lunarDay !== undefined && lunarMonth !== undefined
          ? { lunarDay: clamp(lunarDay, 1, 30), lunarMonth: clamp(lunarMonth, 1, 12), isLeapMonth: false, graveLat: null, graveLng: null, biography: '' }
          : null;
        const draft: PendingWriteAction = {
          kind: 'UpsertMember',
          existingMemberId: null,
          fullName,
          aliases,
          generation,
          phone,
          location,
          occupation,
          isDeceased,
          memorialInfo: memorial,
        };
        return {
          payload: { uiType: 'CONFIRM_WRITE_CARD', action: draft, state: 'PENDING', resultNote: null },
          defaultLeadText: 'Đã trích xuất hồ sơ thành viên cần lưu vào gia phả. Vui lòng kiểm tra kỹ và bấm "Xác nhận lưu":',
          defaultSpeechText: `Đã soạn hồ sơ thành viên ${fullName}, đời thứ ${generation}. Vui lòng bấm Xác nhận lưu.`,
          toolLabel: `${TOOL_DRAFT_UPSERT_MEMBER}(Human-in-the-Loop)`,
          resultJson: { status: 'PENDING_CONFIRMATION', full_name: fullName },
        };
      }

      default:
        return {
          payload: { uiType: 'TEXT' },
          defaultLeadText: `Công cụ ${call.name} chưa được hỗ trợ.`,
          defaultSpeechText: 'Yêu cầu chưa được hỗ trợ.',
          toolLabel: call.name,
          resultJson: { error: 'unsupported_tool' },
        };
    }
  };

  const executeModelTurn = async (modelName: string, input: string | GeminiPart[], ctx: AgentContext): Promise<ChatMessage> => {
    const chat = await chatFactory(modelName, SYSTEM_PROMPT);
    const firstResponse = await chat.sendMessage(input);
    const functionCalls = firstResponse.functionCalls ?? [];

    if (functionCalls.length === 0) {
      const replyText = nonBlank(firstResponse.text?.trim(), 'Tôi chưa nhận được câu trả lời rõ ràng. Mời bác/anh chị hỏi lại cụ thể hơn.');
      return geminiMessage(replyText, replyText, { uiType: 'TEXT' }, 'gemini_direct');
    }

    const call = functionCalls[0];
    const execution = executeToolCall(call, ctx);
    let finalResponse: GeminiReply | null = null;
    try {
      finalResponse = await chat.sendMessage([{ functionResponse: { name: call.name, response: execution.resultJson } }]);
    } catch {
      finalResponse = null;
    }

    const finalText = nonBlank(finalResponse?.text?.trim(), execution.defaultLeadText);
    return geminiMessage(finalText, execution.defaultSpeechText.trim() === '' ? finalText : execution.defaultSpeechText, execution.payload, execution.toolLabel);
  };

  const runGeminiWithFallback = async (
    input: string | GeminiPart[],
    ctx: AgentContext,
    offlineFallback: () => Promise<ChatMessage>,
  ): Promise<ChatMessage> => {
    const modelsToTry = [...new Set([primaryModel, fallbackModel])];
    let lastError: unknown = null;

    for (const modelName of modelsToTry) {
      try {
        return await executeModelTurn(modelName, input, ctx);
      } catch (error) {
        lastError = error;
      }
    }

    // Fallback về AI mẫu cục bộ nếu mất mạng hoặc API chưa bật, đính kèm ghi chú minh bạch
    const localMsg = await offlineFallback();
    const rawReason = lastError instanceof Error && lastError.message !== ''
      ? lastError.message
      : 'Không kết nối được Gemini Cloud';
    const reason = rawReason.slice(0, 100);
    return { ...localMsg, toolUsed: `${localMsg.toolUsed ?? 'local'} (fallback: ${reason})` };
  };

  return {
    isCloudGeminiConnected: true,
    async processTextQuery(userText: string, ctx: AgentContext): Promise<ChatMessage> {
      const check = quota.checkAndConsumeText(userText.length);
      if (!check.allowed) {
        const localMsg = await fallback.processTextQuery(userText, ctx);
        return { ...localMsg, text: `${localMsg.text}\n\n(${check.reasonVi})`, toolUsed: 'quota_guard_local' };
      }
      const contextNote = buildContextPrompt(ctx);
      return runGeminiWithFallback(`${contextNote}\n\nCâu hỏi của người dùng: ${userText}`, ctx, () =>
        fallback.processTextQuery(userText, ctx));
    },
    async processVoiceAudio(audio: RecordedAudio, ctx: AgentContext): Promise<ChatMessage> {
      const check = quota.checkAndConsumeAudio(audio.durationMillis, audio.sizeBytes);
      if (!check.allowed) {
        const localMsg = await fallback.processVoiceAudio(audio, ctx);
        return { ...localMsg, text: `${check.reasonVi}\n\n${localMsg.text}`, toolUsed: 'quota_guard_local' };
      }
      const audioBase64 = await blobToBase64(audio.blob);
      if (audioBase64 === '') {
        return fallback.processVoiceAudio(audio, ctx);
      }
      const contextNote = buildContextPrompt(ctx);
      const input: GeminiPart[] = [
        { inlineData: { mimeType: 'audio/mp4', data: audioBase64 } },
        {
          text: `${contextNote}\n\nNgười dùng vừa nói bằng giọng tiếng Việt trong đoạn ghi âm đính kèm. `
            + 'Hãy nghe kỹ (kể cả giọng địa phương, tên riêng, biệt danh) và gọi đúng Tool để trả lời.',
        },
      ];
      return runGeminiWithFallback(input, ctx, () => fallback.processVoiceAudio(audio, ctx));
    },
  };
}
