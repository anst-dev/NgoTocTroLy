/**
 * Test geminiRepository — port các điểm chính của FirestoreAndAiContractTest + luồng Function Calling/fallback.
 * Dùng chatFactory fake (không gọi mạng) và fake ClanRepository tái sử dụng từ localAgent.test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_FALLBACK_MODEL,
  DEFAULT_PRIMARY_MODEL,
  SYSTEM_PROMPT,
  TOOL_CREATE_SUPPORT,
  TOOL_DRAFT_UPSERT_MEMBER,
  TOOL_FIND_MEMBER,
  TOOL_SEARCH_HISTORY,
  TOOL_SEARCH_MENTORS,
  TOOL_TET_PLAN,
  TOOL_UPCOMING_MEMORIALS,
  TOOL_VIEW_SUPPORT,
  TOOL_NAMES,
  buildToolDeclarations,
  configureGemini,
  createGeminiAgent,
} from './geminiRepository';
import type { GeminiPart } from './geminiRepository';
import type { AgentContext, AiRepository, AiUsageLimiter } from '../app/contracts';
import type { ChatMessage, RichCardPayload } from '../domain/types';
import { ctxFor, makeFakeRepo } from './localAgent.test';

const expectPayload = <T extends RichCardPayload['uiType']>(message: ChatMessage, uiType: T): Extract<RichCardPayload, { uiType: T }> => {
  expect(message.payload.uiType).toBe(uiType);
  return message.payload as Extract<RichCardPayload, { uiType: T }>;
};

describe('geminiRepository (FirebaseGeminiAiRepository)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const ask = async (agent: AiRepository, text: string, ctx: AgentContext): Promise<ChatMessage> => {
    const pending = agent.processTextQuery(text, ctx);
    await vi.runAllTimersAsync();
    return pending;
  };

  it('1. buildToolDeclarations đủ 8 tool đúng tên Kotlin (firebaseGeminiToolDeclarations_coverAllRequiredTools)', () => {
    const declarations = buildToolDeclarations();
    expect(declarations).toHaveLength(8);
    const names = new Set(declarations.map((declaration) => declaration.name));
    expect(names).toEqual(new Set([
      TOOL_UPCOMING_MEMORIALS,
      TOOL_FIND_MEMBER,
      TOOL_TET_PLAN,
      TOOL_SEARCH_MENTORS,
      TOOL_CREATE_SUPPORT,
      TOOL_VIEW_SUPPORT,
      TOOL_SEARCH_HISTORY,
      TOOL_DRAFT_UPSERT_MEMBER,
    ]));
    expect(DEFAULT_PRIMARY_MODEL).not.toBe('');
    expect(SYSTEM_PROMPT).toContain('Chống bịa đặt dữ liệu');
    expect(TOOL_NAMES).toHaveLength(6);
  });

  it('2. Function call get_upcoming_memorials → MEMORIAL_CARD + toolLabel đúng, final text = defaultLeadText khi chat không trả lời', async () => {
    const models: string[] = [];
    const prompts: string[] = [];
    const sent: (string | GeminiPart[])[] = [];
    let turn = 0;
    const chatFactory = async (model: string, systemPrompt: string) => {
      models.push(model);
      prompts.push(systemPrompt);
      return {
        sendMessage: async (input: string | GeminiPart[]) => {
          sent.push(input);
          turn++;
          return turn === 1
            ? { functionCalls: [{ name: TOOL_UPCOMING_MEMORIALS, args: { days_ahead: 45 } }] }
            : {};
        },
      };
    };
    const agent = createGeminiAgent(makeFakeRepo(), { chatFactory });
    const message = await ask(agent, 'Giỗ sắp tới', ctxFor(null));

    // Model chính thành công → không thử model fallback
    expect(models).toEqual([DEFAULT_PRIMARY_MODEL]);
    expect(prompts[0]).toBe(SYSTEM_PROMPT);

    // Lượt 1 gửi prompt ngữ cảnh + câu hỏi; lượt 2 gửi function response về chat
    expect(sent[0]).toContain('Ngữ cảnh người đang hỏi: Chưa chọn hồ sơ; Quyền Bô lão/Ban trị sự: false.');
    expect(sent[0]).toContain('Câu hỏi của người dùng: Giỗ sắp tới');
    const parts = sent[1] as GeminiPart[];
    const response = 'functionResponse' in parts[0] ? parts[0].functionResponse : null;
    expect(response?.name).toBe(TOOL_UPCOMING_MEMORIALS);
    expect(response?.response).toMatchObject({ count: expect.any(Number) });

    const payload = expectPayload(message, 'MEMORIAL_CARD');
    expect(payload.memorials.length).toBeGreaterThan(0);
    expect(message.text).toMatch(/^Tìm thấy \d+ ngày giỗ sắp tới \(đã tự động quy đổi Âm – Dương lịch\):$/);
    expect(message.speechText).toContain('Gần nhất là giỗ');
    expect(message.toolUsed).toBe('get_upcoming_memorials(days_ahead=45)');
    expect(message.isSampleAiOutput).toBe(false);
  });

  it('3. Chat trả văn trực tiếp (không gọi tool) → TEXT + toolUsed "gemini_direct"', async () => {
    const chatFactory = async () => ({
      sendMessage: async () => ({ text: '  Xin chào bác/anh chị!  ' }),
    });
    const agent = createGeminiAgent(makeFakeRepo(), { chatFactory });
    const message = await ask(agent, 'Xin chào', ctxFor(null));
    expectPayload(message, 'TEXT');
    expect(message.text).toBe('Xin chào bác/anh chị!');
    expect(message.speechText).toBe('Xin chào bác/anh chị!');
    expect(message.toolUsed).toBe('gemini_direct');
    expect(message.isSampleAiOutput).toBe(false);
  });

  it('4. Cả 2 model lỗi → fallback localAgent kèm ghi chú "(fallback: …)"', async () => {
    const models: string[] = [];
    const chatFactory = async (model: string) => {
      models.push(model);
      throw new Error('AI chưa bật');
    };
    const agent = createGeminiAgent(makeFakeRepo(), { chatFactory });
    const message = await ask(agent, 'Giỗ sắp tới', ctxFor(null));

    expect(models).toEqual([DEFAULT_PRIMARY_MODEL, DEFAULT_FALLBACK_MODEL]);
    expectPayload(message, 'MEMORIAL_CARD');
    expect(message.isSampleAiOutput).toBe(true);
    expect(message.toolUsed).toBe(`get_upcoming_memorials(days_ahead=45) (fallback: AI chưa bật)`);
  });

  it('5. Quota guard chặn → trả kết quả localAgent với toolUsed "quota_guard_local"', async () => {
    const quota: AiUsageLimiter = {
      checkAndConsumeText: () => ({ allowed: false, reasonVi: 'Đã hết hạn mức hôm nay.' }),
      checkAndConsumeAudio: () => ({ allowed: false, reasonVi: 'Đoạn ghi âm vượt giới hạn bảo vệ (30s / 1 MB) để tránh tiêu tốn quota.' }),
      remainingDailyQuota: () => 0,
    };
    let factoryCalls = 0;
    const chatFactory = async () => {
      factoryCalls++;
      throw new Error('không được gọi');
    };
    const agent = createGeminiAgent(makeFakeRepo(), { quota, chatFactory });
    const message = await ask(agent, 'Giỗ sắp tới', ctxFor(null));

    expect(factoryCalls).toBe(0);
    expect(message.toolUsed).toBe('quota_guard_local');
    expect(message.text).toContain('(Đã hết hạn mức hôm nay.)');
    expect(message.isSampleAiOutput).toBe(true);
  });

  it('6. Chưa cấu hình Firebase (chatFactory mặc định) → fail-safe về localAgent', async () => {
    configureGemini(null);
    const agent = createGeminiAgent(makeFakeRepo());
    const message = await ask(agent, 'Giỗ sắp tới', ctxFor(null));
    expectPayload(message, 'MEMORIAL_CARD');
    expect(message.isSampleAiOutput).toBe(true);
    expect(message.toolUsed).toBe('get_upcoming_memorials(days_ahead=45) (fallback: Firebase AI Logic chưa cấu hình)');
  });
});
