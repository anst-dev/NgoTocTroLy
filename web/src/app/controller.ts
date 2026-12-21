/**
 * Controller toàn ứng dụng — port của ui/chat/ChatViewModel.kt (806 dòng).
 * Chat-first: hội thoại AI + 8 rich card, ghi dữ liệu qua Human-in-the-Loop (CONFIRM_WRITE_CARD),
 * mọi chuỗi tiếng Việt giữ nguyên văn Kotlin.
 */
import { createLocalRepository } from '../data/localRepository';
import type {
  ChatMessage,
  ClanDb,
  ConfirmWriteState,
  Member,
  MemorialInfo,
  PendingWriteAction,
  Relationship,
  RichCardPayload,
  RsvpStatus,
  SupportVisibility,
  UpcomingMemorial,
} from '../domain/types';
import { VISIBILITY_LABEL } from '../domain/types';
import { resolveRelation } from '../domain/kinship';
import { formatSolarVietnamese, nextMemorialOccurrence, todaySolarVietnam } from '../domain/lunarCalendar';
import { createStore } from '../lib/store';
import { fail, uid, type Result } from '../lib/utils';
import { setPlatformNotifier } from '../platform/notify';
import { createRecorder } from '../platform/recorder';
import { createSpeechRecognizer } from '../platform/speechRecognition';
import { applyTextScale, applyTheme } from '../platform/theme';
import { createTts } from '../platform/tts';
import { DEFAULT_PREFS, STORAGE_KEYS } from './contracts';
import type {
  AddMemberInput,
  AgentContext,
  AiRepository,
  AppTab,
  ChatUiState,
  ClanAuthRepository,
  ClanAuthState,
  ClanRepository,
  CloudSync,
  Controller,
  RecordedAudio,
  SpeechRecognizer,
  SpeechSynthesizer,
  StoredPrefs,
  ThemeMode,
  VoiceRecorder,
} from './contracts';

const MIC_DENIED_TEXT = 'Cần quyền Micro để ghi âm giọng nói. Bạn vẫn có thể nhập câu hỏi bên dưới.';
const MIC_FAILED_TEXT = 'Không thể khởi động Micro ghi âm trên thiết bị này.';
const BOOTING_TEXT = 'Trợ lý đang khởi động, mời hỏi lại sau ít giây.';

type ConfirmWritePayload = Extract<RichCardPayload, { uiType: 'CONFIRM_WRITE_CARD' }>;

/** Trạng thái mới của thẻ xác nhận (CONFIRMED/CANCELLED) kèm ghi chú kết quả. */
const withConfirmState = (payload: ConfirmWritePayload, state: ConfirmWriteState, resultNote: string): ConfirmWritePayload => ({
  ...payload,
  state,
  resultNote,
});

/** Khung tin nhắn với giá trị mặc định giống data class ChatMessage của Kotlin. */
const chatMessage = (spec: Pick<ChatMessage, 'sender' | 'text'> & Partial<ChatMessage>): ChatMessage => ({
  id: uid(),
  speechText: spec.text,
  payload: { uiType: 'TEXT' },
  toolUsed: null,
  isSampleAiOutput: false,
  timestampMillis: Date.now(),
  ...spec,
});

/** Thông báo lỗi từ ngoại lệ (thay `e.localizedMessage ?: "…"` của Kotlin). */
const errorMessage = (err: unknown, fallback: string): string =>
  (err instanceof Error ? err.message : String(err ?? '')) || fallback;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** buildWelcomeMessage của Kotlin — nguyên văn từng dấu câu. */
function buildWelcomeMessage(): ChatMessage {
  return chatMessage({
    sender: 'ASSISTANT',
    text: 'Kính chào bác và anh chị đến với Ngô Tộc AI. Mời bấm 1 trong 4 gợi ý nhanh bên dưới (Giỗ sắp tới, Lịch chúc Tết, Tìm Mentor, Nghe lịch sử họ Ngô), hoặc giữ nút Micro để hỏi trực tiếp về vai vế, biệt danh (như "Chú Ba", "Ông Cuội") hay ngày giỗ tổ tiên.',
    speechText:
      'Kính chào bác và anh chị đến với Ngô Tộc AI. Mời bấm các nút gợi ý nhanh hoặc giữ nút Micro để hỏi về ngày giỗ, vai vế hay lịch sử họ Ngô.',
  });
}

/** Agent tạm trước khi main.tsx gắn Gemini (attachAgent) — luôn trả lời chờ, chưa nối cloud. */
function createBootingAgent(): AiRepository {
  const reply = (): ChatMessage => chatMessage({ sender: 'ASSISTANT', text: BOOTING_TEXT, isSampleAiOutput: true });
  return {
    isCloudGeminiConnected: false,
    processTextQuery: () => Promise.resolve(reply()),
    processVoiceAudio: () => Promise.resolve(reply()),
  };
}

/** NoOpClanAuthRepository của Kotlin — mọi đăng nhập đều thất bại cục bộ. */
function createNoOpAuth(isConfigured: boolean): ClanAuthRepository {
  const auth = createStore<ClanAuthState>({
    isFirebaseConfigured: isConfigured,
    isSignedIn: false,
    uid: null,
    email: null,
    displayName: null,
    role: 'ADMIN_ELDER',
    isBusy: false,
    errorMessage: null,
  });
  const denied = (): Result<ClanAuthState> => ({ ok: false, error: 'Chưa cấu hình google-services.json cho Firebase.' });
  return {
    auth,
    signInWithGoogle: () => Promise.resolve(denied()),
    signInWithEmailPassword: () => Promise.resolve(denied()),
    registerWithEmailPassword: () => Promise.resolve(denied()),
    signOut: () => Promise.resolve(),
    clearError: () => auth.set({ errorMessage: null }),
  };
}

/** Bản no-op nội bộ khi chưa có FirestoreSyncedClanRepository (W2b). */
function createLocalCloud(): CloudSync {
  return {
    isConfigured: false,
    start: () => {},
    stop: () => {},
    onLocalWrite: () => {},
    seedCloudIfEmpty: () => Promise.resolve(fail('Chế độ cục bộ chưa kết nối Cloud Firestore.')),
  };
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.prefs);
    if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<StoredPrefs>) };
  } catch {
    // Prefs hỏng → dùng mặc định
  }
  return { ...DEFAULT_PREFS };
}

/** Phục hồi hội thoại cũ (≤ 50 tin nhắn gần nhất); không có → giữ welcome message. */
function restoreChat(): ChatMessage[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEYS.chat) ?? 'null');
    if (Array.isArray(parsed) && parsed.length > 0) return (parsed as ChatMessage[]).slice(-50);
  } catch {
    // Chat hỏng → giữ welcome message
  }
  return [];
}

/** computeUpcomingMemorials của Kotlin — nguyên văn (không lọc daysAhead). */
function computeUpcomingMemorials(
  members: Member[],
  relationships: Relationship[],
  requester: Member | null,
): UpcomingMemorial[] {
  const today = todaySolarVietnam();
  return members
    .filter((m): m is Member & { memorialInfo: MemorialInfo } => m.isDeceased && m.memorialInfo !== null)
    .map((member) => {
      const info = member.memorialInfo;
      const occurrence = nextMemorialOccurrence(info.lunarDay, info.lunarMonth, info.isLeapMonth, today);
      const leapSuffix = info.isLeapMonth ? ' (nhuận)' : '';
      const relation = resolveRelation(requester, member, members, relationships);
      return {
        member,
        relationLabel: relation.suggestedAddressing,
        lunarDateText: `${info.lunarDay}/${info.lunarMonth}${leapSuffix} Âm lịch`,
        solarDateText: formatSolarVietnamese(occurrence.solarDate),
        daysRemaining: occurrence.daysRemaining,
      };
    })
    .sort((a, b) => a.daysRemaining - b.daysRemaining);
}

type ControllerOptions = {
  repo?: ClanRepository;
  agent?: AiRepository;
  recorder?: VoiceRecorder;
  tts?: SpeechSynthesizer;
  recognizer?: SpeechRecognizer;
  auth?: ClanAuthRepository;
  cloud?: CloudSync;
};

const agentSlots = new WeakMap<Controller, { current: AiRepository }>();

export function createController(opts: ControllerOptions = {}): Controller {
  const repo = opts.repo ?? createLocalRepository();
  const cloud = opts.cloud ?? createLocalCloud();
  const authRepo = opts.auth ?? createNoOpAuth(cloud.isConfigured);
  const recorder = opts.recorder ?? createRecorder();
  const tts = opts.tts ?? createTts();
  const recognizer = opts.recognizer ?? createSpeechRecognizer();
  const agentSlot: { current: AiRepository } = { current: opts.agent ?? createBootingAgent() };

  // Prefs: đọc localStorage (merge DEFAULT_PREFS); mỗi thay đổi → persist + áp theme/chữ lớn
  const prefs = createStore<StoredPrefs>(loadPrefs());
  let cleanupTheme = applyTheme(prefs.get().theme);
  applyTextScale(prefs.get().largeTextMode);
  prefs.subscribe(() => {
    const next = prefs.get();
    try {
      localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(next));
    } catch {
      // Ignored
    }
    cleanupTheme();
    cleanupTheme = applyTheme(next.theme);
    applyTextScale(next.largeTextMode);
  });

  // (a) activeMember: prefs.activeMemberId → m_anh_minh → m_ngo_sy_tuan_anh → người còn sống đầu tiên
  const initialDb: ClanDb = repo.db.get();
  const initialActive =
    initialDb.members.find((m) => m.id === prefs.get().activeMemberId) ??
    initialDb.members.find((m) => !m.isDeceased && m.id === 'm_anh_minh') ??
    initialDb.members.find((m) => !m.isDeceased && m.id === 'm_ngo_sy_tuan_anh') ??
    initialDb.members.find((m) => !m.isDeceased) ??
    null;
  const restored = restoreChat();
  const initialMessages = restored.length > 0 ? restored : [buildWelcomeMessage()];

  const state = createStore<ChatUiState>({
    tab: 'CHAT',
    messages: initialMessages,
    inputText: '',
    isProcessing: false,
    isAdminOrElder: true,
    activeMember: initialActive,
    upcomingMemorials: computeUpcomingMemorials(initialDb.members, initialDb.relationships, initialActive),
    showProfileSheet: false,
    showAiNoticeBanner: true,
    isCloudGeminiConnected: agentSlot.current.isCloudGeminiConnected,
    auth: authRepo.auth.get(),
    notice: null,
  });

  // (b) DB đổi → tính lại activeMember (nếu id mất → m_anh_minh → m_ngo_sy_tuan_anh → người sống đầu tiên) + ngày giỗ sắp tới
  repo.db.subscribe(() => {
    const { members, relationships } = repo.db.get();
    state.set((s) => {
      const current = s.activeMember;
      const living = members.filter((m) => !m.isDeceased);
      const selected =
        (current !== null ? members.find((m) => m.id === current.id) : undefined) ??
        living.find((m) => m.id === 'm_anh_minh') ??
        living.find((m) => m.id === 'm_ngo_sy_tuan_anh') ??
        living[0] ??
        null;
      return {
        activeMember: selected,
        upcomingMemorials: computeUpcomingMemorials(members, relationships, selected),
      };
    });
  });

  // Lưu hội thoại mỗi khi messages đổi (chỉ khi còn tin nhắn)
  let persistedMessages = state.get().messages;
  state.subscribe(() => {
    const messages = state.get().messages;
    if (messages === persistedMessages) return;
    persistedMessages = messages;
    if (messages.length === 0) return;
    try {
      localStorage.setItem(STORAGE_KEYS.chat, JSON.stringify(messages.slice(-50)));
    } catch {
      // Ignored
    }
  });

  function notify(message: string): void {
    state.set({ notice: message });
  }

  const agentContext = (): AgentContext => ({
    activeMember: state.get().activeMember,
    isAdminOrElder: state.get().isAdminOrElder,
  });

  function appendAssistantMessage(reply: ChatMessage): void {
    state.set((s) => ({ messages: [...s.messages, reply], isProcessing: false }));
    const autoRead = prefs.get().ttsAutoRead;
    if (autoRead && reply.speechText.trim() !== '') tts.speak(reply.speechText, reply.id);
  }

  async function respondAsText(userText: string): Promise<void> {
    try {
      const reply = await agentSlot.current.processTextQuery(userText, agentContext());
      appendAssistantMessage(reply);
    } catch (err) {
      state.set({ isProcessing: false, notice: errorMessage(err, 'Không thể xử lý yêu cầu lúc này.') });
    }
  }

  async function respondAsVoice(recorded: RecordedAudio): Promise<void> {
    try {
      const reply = await agentSlot.current.processVoiceAudio(recorded, agentContext());
      appendAssistantMessage(reply);
    } catch (err) {
      state.set({ isProcessing: false, notice: errorMessage(err, 'Lỗi xử lý tệp âm thanh.') });
    }
  }

  function sendTextQuery(query: string): void {
    const clean = query.trim();
    if (clean === '' || state.get().isProcessing) return;
    const userMessage = chatMessage({ sender: 'USER', text: clean });
    state.set((s) => ({ messages: [...s.messages, userMessage], isProcessing: true, notice: null }));
    void respondAsText(clean);
  }

  function onInputTextChanged(text: string): void {
    state.set({ inputText: text, notice: null });
  }

  function sendCurrentInput(): void {
    const text = state.get().inputText.trim();
    if (text === '') return;
    state.set({ inputText: '' });
    sendTextQuery(text);
  }

  async function beginVoiceRecording(): Promise<boolean> {
    tts.stop();
    const started = await recorder.startRecording();
    if (!started) notify(recorder.lastFailure === 'denied' ? MIC_DENIED_TEXT : MIC_FAILED_TEXT);
    return started;
  }

  async function finishVoiceRecording(): Promise<void> {
    if (!recorder.isRecording.get()) return;
    const recorded = await recorder.stopRecording();
    if (recorded === null) {
      notify('Hãy giữ nút Mic lâu hơn một chút để ghi âm câu hỏi.');
      return;
    }
    const secText = (recorded.durationMillis / 1000).toFixed(1);
    const userVoiceBubble = chatMessage({ sender: 'USER', text: `Tin nhắn thoại (${secText}s • .m4a)` });
    state.set((s) => ({ messages: [...s.messages, userVoiceBubble], isProcessing: true, notice: null }));

    const agent = agentSlot.current;
    if (agent.isCloudGeminiConnected) {
      await respondAsVoice(recorded);
      return;
    }
    // Tính năng Web thêm: nhận diện giọng nói miễn phí khi chưa nối Gemini
    recognizer.begin();
    const transcript = await recognizer.finish();
    if (transcript !== '') await respondAsText(transcript);
    else await respondAsVoice(recorded);
  }

  function cancelVoiceRecording(): void {
    recorder.cancelRecording();
  }

  function toggleTtsAutoRead(): void {
    const next = !prefs.get().ttsAutoRead;
    prefs.set({ ttsAutoRead: next });
    if (!next) tts.stop();
  }

  function toggleSpeakMessage(messageId: string, textToRead: string): void {
    tts.toggleSpeak(textToRead, messageId);
  }

  function onTetRsvpSelected(messageId: string, scheduleId: string, status: RsvpStatus): void {
    const member = state.get().activeMember;
    if (member === null) return;
    const updated = repo.updateTetRsvp(scheduleId, member.id, member.fullName, status);
    if (updated === null) return;
    cloud.onLocalWrite('tetSchedules', updated.id);
    state.set((s) => ({
      messages: s.messages.map((msg) =>
        msg.id === messageId && msg.payload.uiType === 'TET_RSVP_CARD'
          ? { ...msg, payload: { uiType: 'TET_RSVP_CARD', schedule: updated } }
          : msg,
      ),
    }));
  }

  function onToggleSupportResolved(messageId: string, requestId: string): void {
    const request = repo.toggleSupportRequestResolved(requestId);
    if (request === null) return;
    cloud.onLocalWrite('supportRequests', request.id);
    const refreshed = repo.getSupportRequests(state.get().isAdminOrElder);
    state.set((s) => ({
      messages: s.messages.map((msg) =>
        msg.id === messageId && msg.payload.uiType === 'SUPPORT_CARD'
          ? { ...msg, payload: { uiType: 'SUPPORT_CARD', requests: refreshed } }
          : msg,
      ),
    }));
  }

  /** 3 nhánh PendingWriteAction — nguyên văn Kotlin (kèm push dữ liệu xuống Cloud sau mỗi ghi). */
  function writeFollowUp(action: PendingWriteAction): ChatMessage {
    const isSample = !agentSlot.current.isCloudGeminiConnected;
    switch (action.kind) {
      case 'CreateSupportRequest': {
        const created = repo.createSupportRequest(
          action.title,
          action.description,
          action.visibility,
          action.createdBy,
          action.createdByName,
        );
        cloud.onLocalWrite('supportRequests', created.id);
        return chatMessage({
          sender: 'ASSISTANT',
          text: `Đã lưu yêu cầu vào Vòng tròn hỗ trợ (${VISIBILITY_LABEL[created.visibility]}):`,
          speechText: `Đã lưu thành công yêu cầu hỗ trợ ${created.title}.`,
          payload: { uiType: 'SUPPORT_CARD', requests: [created] },
          toolUsed: 'commit:support_requests',
          isSampleAiOutput: isSample,
        });
      }
      case 'CreateTetSchedule': {
        const created = repo.createTetSchedule(action.title, action.startTimeIso, action.stops, action.leaderName);
        cloud.onLocalWrite('tetSchedules', created.id);
        return chatMessage({
          sender: 'ASSISTANT',
          text: 'Đã lưu tuyến lịch chúc Tết mới vào sổ lịch chi họ:',
          speechText: `Đã lưu thành công tuyến lịch chúc Tết ${created.title}.`,
          payload: { uiType: 'TET_RSVP_CARD', schedule: created },
          toolUsed: 'commit:tet_schedules',
          isSampleAiOutput: isSample,
        });
      }
      case 'UpsertMember': {
        const member: Member = {
          id: action.existingMemberId ?? `m_${uid().slice(0, 8)}`,
          fullName: action.fullName,
          aliases: action.aliases,
          generation: action.generation,
          isDeceased: action.isDeceased,
          avatarUrl: '',
          phone: action.phone,
          zaloLink: action.phone.trim() !== '' ? `https://zalo.me/${action.phone}` : '',
          location: action.location,
          occupation: action.occupation,
          mentorTags: [],
          isMentorAvailable: false,
          memorialInfo: action.memorialInfo,
        };
        repo.upsertMember(member);
        cloud.onLocalWrite('members', member.id);
        const resolved = repo.findMemberAndRelation(action.fullName, state.get().activeMember?.id ?? null)[0] ?? null;
        if (resolved !== null) {
          return chatMessage({
            sender: 'ASSISTANT',
            text: `Đã cập nhật thành viên ${member.fullName} vào cơ sở dữ liệu gia phả nội bộ:`,
            speechText: `Đã lưu thành công hồ sơ của ${member.fullName} vào sổ gia phả.`,
            payload: { uiType: 'MEMBER_CARD', memberWithRelation: resolved },
            toolUsed: 'commit:members',
            isSampleAiOutput: isSample,
          });
        }
        return chatMessage({
          sender: 'ASSISTANT',
          text: `Đã lưu thành viên ${member.fullName} vào sổ gia phả.`,
          toolUsed: 'commit:members',
          isSampleAiOutput: isSample,
        });
      }
    }
  }

  async function onConfirmWriteAction(messageId: string): Promise<void> {
    const target = state.get().messages.find((msg) => msg.id === messageId);
    const confirm = target !== undefined && target.payload.uiType === 'CONFIRM_WRITE_CARD' ? target.payload : null;
    if (confirm === null || confirm.state !== 'PENDING') return;
    const followUp = writeFollowUp(confirm.action);
    state.set((s) => ({
      messages: [
        ...s.messages.map((msg) =>
          msg.id === messageId && msg.payload.uiType === 'CONFIRM_WRITE_CARD'
            ? { ...msg, payload: withConfirmState(msg.payload, 'CONFIRMED', 'Đã xác nhận và ghi vào cơ sở dữ liệu.') }
            : msg,
        ),
        followUp,
      ],
    }));
    if (prefs.get().ttsAutoRead) tts.speak(followUp.speechText, followUp.id);
  }

  function onCancelWriteAction(messageId: string): void {
    state.set((s) => ({
      messages: s.messages.map((msg) =>
        msg.id === messageId && msg.payload.uiType === 'CONFIRM_WRITE_CARD'
          ? { ...msg, payload: withConfirmState(msg.payload, 'CANCELLED', 'Đã hủy thao tác. Không có dữ liệu nào bị thay đổi.') }
          : msg,
      ),
    }));
  }

  function selectTab(tab: AppTab): void {
    state.set({ tab });
  }

  function askAiFromOtherTab(query: string): void {
    state.set({ tab: 'CHAT' });
    sendTextQuery(query);
  }

  function selectActiveMember(member: Member): void {
    const { members, relationships } = repo.db.get();
    state.set({ activeMember: member, upcomingMemorials: computeUpcomingMemorials(members, relationships, member) });
    prefs.set({ activeMemberId: member.id });
  }

  function updateTetRsvpDirect(scheduleId: string, status: RsvpStatus): void {
    const member = state.get().activeMember;
    if (member === null) return;
    const updated = repo.updateTetRsvp(scheduleId, member.id, member.fullName, status);
    if (updated === null) return;
    cloud.onLocalWrite('tetSchedules', updated.id);
    // Đồng bộ luôn thẻ TET_RSVP_CARD đang mở trong luồng Chat (nếu có)
    state.set((s) => ({
      messages: s.messages.map((msg) =>
        msg.payload.uiType === 'TET_RSVP_CARD' && msg.payload.schedule.id === scheduleId
          ? { ...msg, payload: { uiType: 'TET_RSVP_CARD', schedule: updated } }
          : msg,
      ),
    }));
  }

  function toggleSupportResolvedDirect(requestId: string): void {
    const request = repo.toggleSupportRequestResolved(requestId);
    if (request === null) return;
    cloud.onLocalWrite('supportRequests', request.id);
    const refreshed = repo.getSupportRequests(state.get().isAdminOrElder);
    state.set((s) => ({
      messages: s.messages.map((msg) =>
        msg.payload.uiType === 'SUPPORT_CARD' ? { ...msg, payload: { uiType: 'SUPPORT_CARD', requests: refreshed } } : msg,
      ),
    }));
  }

  function addMemberDirectly(input: AddMemberInput): void {
    const cleanName = input.fullName.trim();
    if (cleanName === '') return;
    const newId = `m_${uid().slice(0, 8)}`;
    const aliases = input.aliasesText.split(',').map((a) => a.trim()).filter((a) => a !== '');
    const memorial = input.isDeceased && input.lunarDay !== null && input.lunarMonth !== null
      ? {
          lunarDay: clamp(input.lunarDay, 1, 30),
          lunarMonth: clamp(input.lunarMonth, 1, 12),
          isLeapMonth: false,
          graveLat: null,
          graveLng: null,
          biography: '',
        }
      : null;
    const cleanPhone = input.phone.trim();
    const member: Member = {
      id: newId,
      fullName: cleanName,
      aliases,
      generation: clamp(input.generation, 1, 12),
      isDeceased: input.isDeceased,
      avatarUrl: '',
      phone: cleanPhone,
      zaloLink: cleanPhone !== '' ? `https://zalo.me/${cleanPhone}` : '',
      location: input.location.trim(),
      occupation: input.occupation.trim(),
      mentorTags: [],
      isMentorAvailable: false,
      memorialInfo: memorial,
    };
    repo.upsertMember(member);
    cloud.onLocalWrite('members', newId);

    if (input.relatedMemberId !== null && input.relatedMemberId.trim() !== '' && input.relationType !== null) {
      const rel: Relationship = {
        id: `r_${uid().slice(0, 8)}`,
        fromMemberId: newId,
        toMemberId: input.relatedMemberId,
        relationType: input.relationType,
      };
      repo.upsertRelationship(rel);
      cloud.onLocalWrite('relationships', rel.id);
    }
    notify(`Đã thêm ${cleanName} vào sơ đồ gia phả.`);
  }

  function updateMemberDirectly(memberId: string, input: AddMemberInput): void {
    const cleanName = input.fullName.trim();
    if (cleanName === '') return;
    const existing = repo.db.get().members.find((m) => m.id === memberId);
    if (existing === undefined) return;
    const aliases = input.aliasesText.split(',').map((a) => a.trim()).filter((a) => a !== '');
    // Giữ nguyên tiểu sử / tọa độ mộ đã có: form chỉ sửa ngày/tháng ÂL. Tắt "đã khuất" → KHÔNG xóa
    // dữ liệu giỗ cũ (sheet vốn chỉ hiện giỗ khi isDeceased), bật lại là còn nguyên.
    const memorial: MemorialInfo | null = input.isDeceased
      ? {
          lunarDay: input.lunarDay !== null ? clamp(input.lunarDay, 1, 30) : (existing.memorialInfo?.lunarDay ?? 1),
          lunarMonth: input.lunarMonth !== null ? clamp(input.lunarMonth, 1, 12) : (existing.memorialInfo?.lunarMonth ?? 1),
          isLeapMonth: existing.memorialInfo?.isLeapMonth ?? false,
          graveLat: existing.memorialInfo?.graveLat ?? null,
          graveLng: existing.memorialInfo?.graveLng ?? null,
          biography: existing.memorialInfo?.biography ?? '',
        }
      : existing.memorialInfo;
    const cleanPhone = input.phone.trim();
    const member: Member = {
      ...existing,
      fullName: cleanName,
      aliases,
      generation: clamp(input.generation, 1, 12),
      isDeceased: input.isDeceased,
      phone: cleanPhone,
      zaloLink: cleanPhone !== '' ? `https://zalo.me/${cleanPhone}` : '',
      location: input.location.trim(),
      occupation: input.occupation.trim(),
      memorialInfo: memorial,
    };
    repo.upsertMember(member);
    cloud.onLocalWrite('members', member.id);

    // Đang đặt chính người này làm "tôi" → làm mới hồ sơ + ngày giỗ sắp tới ngay trên Chat
    if (state.get().activeMember?.id === member.id) selectActiveMember(member);
    notify(`Đã cập nhật hồ sơ ${cleanName}.`);
  }

  function createTetScheduleDirectly(title: string, startTimeIso: string, stopsText: string, leaderName: string): void {
    const cleanTitle = title.trim();
    if (cleanTitle === '') return;
    const stops = stopsText.split(/[,\n→]/).map((s) => s.trim()).filter((s) => s !== '');
    if (stops.length === 0) stops.push('Từ đường Chi họ Ngô');
    const created = repo.createTetSchedule(
      cleanTitle,
      startTimeIso.trim() !== '' ? startTimeIso.trim() : '08:00 • Sáng Mùng 1 Tết',
      stops,
      leaderName.trim() !== '' ? leaderName.trim() : (state.get().activeMember?.fullName ?? 'Trưởng đoàn'),
    );
    cloud.onLocalWrite('tetSchedules', created.id);
    notify(`Đã lưu tuyến lịch chúc Tết "${cleanTitle}".`);
  }

  function createSupportRequestDirectly(title: string, description: string, visibility: SupportVisibility): void {
    const cleanTitle = title.trim();
    if (cleanTitle === '') return;
    const active = state.get().activeMember;
    const created = repo.createSupportRequest(
      cleanTitle,
      description.trim() !== '' ? description.trim() : cleanTitle,
      visibility,
      active?.id ?? 'm_anh_minh',
      active?.fullName ?? 'Ngô Đức Minh',
    );
    cloud.onLocalWrite('supportRequests', created.id);
    notify('Đã đăng yêu cầu Vòng tròn hỗ trợ.');
  }

  function toggleLargeTextMode(): void {
    prefs.set({ largeTextMode: !prefs.get().largeTextMode });
  }

  function toggleAdminOrElder(): void {
    state.set((s) => ({ isAdminOrElder: !s.isAdminOrElder }));
  }

  function setTheme(theme: ThemeMode): void {
    prefs.set({ theme });
  }

  function setProfileSheetVisible(visible: boolean): void {
    state.set({ showProfileSheet: visible });
  }

  function dismissAiNoticeBanner(): void {
    state.set({ showAiNoticeBanner: false });
  }

  function clearNotice(): void {
    state.set({ notice: null });
  }

  async function signInWithGoogle(): Promise<void> {
    const result = await authRepo.signInWithGoogle();
    if (result.ok) notify(`Đã đăng nhập tài khoản ${result.value.displayName ?? result.value.email ?? ''}.`);
    else notify(result.error || 'Đăng nhập Google không thành công.');
  }

  const invalidCredentials = (email: string, password: string): string | null =>
    email.trim() === '' || password.length < 6 ? 'Vui lòng nhập email hợp lệ và mật khẩu tối thiểu 6 ký tự.' : null;

  async function signInWithEmail(email: string, password: string): Promise<void> {
    const invalid = invalidCredentials(email, password);
    if (invalid !== null) {
      notify(invalid);
      return;
    }
    const result = await authRepo.signInWithEmailPassword(email, password);
    if (result.ok) notify(`Đã đăng nhập ${result.value.email ?? ''}.`);
    else notify(result.error || 'Đăng nhập thất bại.');
  }

  async function registerWithEmail(email: string, password: string, displayName: string): Promise<void> {
    const invalid = invalidCredentials(email, password);
    if (invalid !== null) {
      notify(invalid);
      return;
    }
    const result = await authRepo.registerWithEmailPassword(email, password, displayName);
    if (result.ok) notify(`Đã tạo tài khoản ${result.value.email ?? ''}.`);
    else notify(result.error || 'Đăng ký thất bại.');
  }

  async function signOutAccount(): Promise<void> {
    await authRepo.signOut();
    notify('Đã đăng xuất tài khoản Cloud.');
  }

  async function syncSeedDataToCloud(): Promise<void> {
    if (!cloud.isConfigured) {
      notify('Chế độ cục bộ chưa kết nối Cloud Firestore.');
      return;
    }
    const isElder = state.get().auth.role === 'ADMIN_ELDER';
    const result = await cloud.seedCloudIfEmpty(isElder);
    if (result.ok) {
      notify(
        result.value > 0
          ? `Đã đồng bộ ${result.value} bản ghi gia phả lên Cloud Firestore.`
          : 'Cloud Firestore đã có dữ liệu và đang đồng bộ tự động.',
      );
    } else {
      notify(result.error || 'Không thể đồng bộ lên Cloud Firestore.');
    }
  }

  // (c) Auth → state + bật/tắt đồng bộ Cloud theo trạng thái đăng nhập
  const onAuthChange = (): void => {
    const auth = authRepo.auth.get();
    state.set((s) => ({
      auth,
      isAdminOrElder: auth.isSignedIn ? auth.role === 'ADMIN_ELDER' : s.isAdminOrElder,
    }));
    if (auth.isSignedIn) cloud.start(auth.role === 'ADMIN_ELDER');
    else cloud.stop();
  };
  authRepo.auth.subscribe(onAuthChange);

  const controller: Controller = {
    state,
    repo,
    recorder,
    tts,
    auth: authRepo,
    cloud,
    get agent(): AiRepository {
      return agentSlot.current;
    },
    prefs,
    onInputTextChanged,
    sendCurrentInput,
    sendTextQuery,
    beginVoiceRecording,
    finishVoiceRecording,
    cancelVoiceRecording,
    toggleTtsAutoRead,
    toggleSpeakMessage,
    onTetRsvpSelected,
    onToggleSupportResolved,
    onConfirmWriteAction,
    onCancelWriteAction,
    selectTab,
    askAiFromOtherTab,
    selectActiveMember,
    updateTetRsvpDirect,
    toggleSupportResolvedDirect,
    addMemberDirectly,
    updateMemberDirectly,
    createTetScheduleDirectly,
    createSupportRequestDirectly,
    toggleLargeTextMode,
    toggleAdminOrElder,
    setTheme,
    setProfileSheetVisible,
    dismissAiNoticeBanner,
    notify,
    clearNotice,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    signOutAccount,
    syncSeedDataToCloud,
  };
  agentSlots.set(controller, agentSlot);

  // (d) Cầu nối thông báo platform (Snackbar) → controller.notify
  setPlatformNotifier(notify);
  return controller;
}

/** main.tsx gắn agent thật (Gemini) sau khi init xong. */
export function attachAgent(controller: Controller, agent: AiRepository): void {
  const slot = agentSlots.get(controller);
  if (slot) slot.current = agent;
  controller.state.set({ isCloudGeminiConnected: agent.isCloudGeminiConnected });
}
