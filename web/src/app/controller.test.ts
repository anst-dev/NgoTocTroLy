import { attachAgent, createController } from './controller';
import {
  STORAGE_KEYS,
  type AiRepository,
  type ClanAuthRepository,
  type ClanAuthState,
  type CloudSync,
  type Controller,
  type RecordFailure,
  type RecordedAudio,
  type SpeechRecognizer,
  type SpeechSynthesizer,
  type StoredPrefs,
  type VoiceRecorder,
} from './contracts';
import type { ChatMessage, Collection, PendingWriteAction } from '../domain/types';
import { createStore, type Store } from '../lib/store';
import { ok, uid, type Result } from '../lib/utils';
import { createLocalRepository } from '../data/localRepository';
import { installBrowserMocks } from '../test/browser';
import { beforeEach, describe, expect, it } from 'vitest';

installBrowserMocks();

// ───────────── Fakes tự định nghĩa (không import src/agent hay src/data khác) ─────────────

function primitiveStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (patch) => {
      const next = (typeof patch === 'function' ? patch(value) : patch) as T;
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((fn) => fn());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Khung tin nhắn test với mặc định giống data class ChatMessage của Kotlin. */
const msg = (spec: Partial<ChatMessage> & Pick<ChatMessage, 'text'>): ChatMessage => ({
  id: uid(),
  sender: 'ASSISTANT',
  speechText: spec.text,
  payload: { uiType: 'TEXT' },
  toolUsed: null,
  isSampleAiOutput: false,
  timestampMillis: Date.now(),
  ...spec,
});

class FakeAgent implements AiRepository {
  isCloudGeminiConnected = false;
  textQueries: string[] = [];
  voiceAudios: RecordedAudio[] = [];
  reply: ChatMessage;
  constructor(reply: ChatMessage = msg({ text: 'Trả lời mẫu' })) {
    this.reply = reply;
  }
  async processTextQuery(userText: string): Promise<ChatMessage> {
    this.textQueries.push(userText);
    return this.reply;
  }
  async processVoiceAudio(audio: RecordedAudio): Promise<ChatMessage> {
    this.voiceAudios.push(audio);
    return msg({ text: 'Đã nhận ghi âm' });
  }
}

class FakeRecorder implements VoiceRecorder {
  isRecording = primitiveStore(false);
  amplitude = primitiveStore(0);
  elapsedMillis = primitiveStore(0);
  lastFailure: RecordFailure = null;
  startResult = true;
  failWith: RecordFailure = null;
  stoppedAudio: RecordedAudio | null = null;
  async startRecording(): Promise<boolean> {
    if (!this.startResult) {
      this.lastFailure = this.failWith;
      return false;
    }
    this.isRecording.set(true);
    return true;
  }
  async stopRecording(): Promise<RecordedAudio | null> {
    if (!this.isRecording.get()) return null;
    this.isRecording.set(false);
    return this.stoppedAudio;
  }
  cancelRecording(): void {
    this.isRecording.set(false);
  }
}

class FakeTts implements SpeechSynthesizer {
  isSpeaking = primitiveStore(false);
  speakingMessageId = primitiveStore<string | null>(null);
  spokenLog: string[] = [];
  stopCount = 0;
  speak(text: string, _messageId: string): void {
    this.spokenLog.push(text);
  }
  toggleSpeak(text: string, _messageId: string): void {
    this.spokenLog.push(text);
  }
  stop(): void {
    this.stopCount += 1;
  }
  shutdown(): void {}
}

class FakeRecognizer implements SpeechRecognizer {
  isAvailable = true;
  transcript = '';
  beginCount = 0;
  begin(): void {
    this.beginCount += 1;
  }
  finish(): Promise<string> {
    return Promise.resolve(this.transcript);
  }
  cancel(): void {}
}

class FakeAuth implements ClanAuthRepository {
  auth = createStore<ClanAuthState>({
    isFirebaseConfigured: true,
    isSignedIn: false,
    uid: null,
    email: null,
    displayName: null,
    role: 'MEMBER',
    isBusy: false,
    errorMessage: null,
  });
  async signInWithGoogle(): Promise<Result<ClanAuthState>> {
    const next: ClanAuthState = { ...this.auth.get(), isSignedIn: true, uid: 'uid_1', email: 'minh@ngotoc.vn', displayName: 'Ngô Đức Minh', role: 'ADMIN_ELDER' };
    this.auth.set(next);
    return ok(next);
  }
  async signInWithEmailPassword(email: string, _password: string): Promise<Result<ClanAuthState>> {
    const next: ClanAuthState = { ...this.auth.get(), isSignedIn: true, uid: 'uid_2', email, displayName: null, role: 'MEMBER' };
    this.auth.set(next);
    return ok(next);
  }
  async registerWithEmailPassword(email: string, _password: string, _displayName: string): Promise<Result<ClanAuthState>> {
    return this.signInWithEmailPassword(email, '');
  }
  async signOut(): Promise<void> {
    this.auth.set({ isSignedIn: false, uid: null, email: null, displayName: null, role: 'MEMBER' });
  }
  clearError(): void {
    this.auth.set({ errorMessage: null });
  }
}

class FakeCloud implements CloudSync {
  isConfigured = true;
  starts: boolean[] = [];
  stops = 0;
  writes: Array<[Collection, string]> = [];
  seedCount: Result<number> = ok(0);
  start(isAdminElder: boolean): void {
    this.starts.push(isAdminElder);
  }
  stop(): void {
    this.stops += 1;
  }
  onLocalWrite(collection: Collection, id: string): void {
    this.writes.push([collection, id]);
  }
  async seedCloudIfEmpty(): Promise<Result<number>> {
    return this.seedCount;
  }
}

// ───────────── Dụng cụ test ─────────────

type Overrides = {
  agent?: FakeAgent;
  recorder?: FakeRecorder;
  tts?: FakeTts;
  recognizer?: FakeRecognizer;
  auth?: FakeAuth;
  cloud?: FakeCloud;
};

function makeController(overrides: Overrides = {}): Controller {
  return createController({
    agent: overrides.agent,
    recorder: overrides.recorder ?? new FakeRecorder(),
    tts: overrides.tts ?? new FakeTts(),
    recognizer: overrides.recognizer ?? new FakeRecognizer(),
    auth: overrides.auth ?? new FakeAuth(),
    cloud: overrides.cloud ?? new FakeCloud(),
  });
}

/** Chờ các chuỗi async (processTextQuery…) hoàn tất. */
const flush = (): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, 0));

const lastMessage = (controller: Controller): ChatMessage =>
  controller.state.get().messages[controller.state.get().messages.length - 1];

const sendConfirmCard = async (controller: Controller, agent: FakeAgent, action: PendingWriteAction): Promise<string> => {
  agent.reply = msg({ text: 'Xác nhận ghi dữ liệu', payload: { uiType: 'CONFIRM_WRITE_CARD', action, state: 'PENDING', resultNote: null } });
  controller.sendTextQuery('Ghi giúp tôi vào sổ');
  await flush();
  return lastMessage(controller).id;
};

beforeEach(() => {
  localStorage.clear();
});

// ───────────── Test ─────────────

describe('ChatViewModel — hội thoại', () => {
  it('Welcome message nguyên văn Kotlin (text + speechText, không phải AI mẫu)', () => {
    const controller = makeController();
    const messages = controller.state.get().messages;
    expect(messages).toHaveLength(1);
    expect(messages[0].text).toBe(
      'Kính chào bác và anh chị đến với Ngô Tộc AI. Mời bấm 1 trong 4 gợi ý nhanh bên dưới (Giỗ sắp tới, Lịch chúc Tết, Tìm Mentor, Nghe lịch sử họ Ngô), hoặc giữ nút Micro để hỏi trực tiếp về vai vế, biệt danh (như "Chú Ba", "Ông Cuội") hay ngày giỗ tổ tiên.',
    );
    expect(messages[0].speechText).toBe(
      'Kính chào bác và anh chị đến với Ngô Tộc AI. Mời bấm các nút gợi ý nhanh hoặc giữ nút Micro để hỏi về ngày giỗ, vai vế hay lịch sử họ Ngô.',
    );
    expect(messages[0].isSampleAiOutput).toBe(false);
    expect(controller.state.get().activeMember?.id).toBe('m_anh_minh');
    expect(controller.state.get().showAiNoticeBanner).toBe(true);
    expect(controller.state.get().isAdminOrElder).toBe(true);
  });

  it('sendTextQuery: thêm cặp user + assistant (MEMORIAL_CARD), tắt processing, không TTS khi tắt tự đọc', async () => {
    const agent = new FakeAgent(msg({ text: 'Danh sách giỗ sắp tới', payload: { uiType: 'MEMORIAL_CARD', memorials: [] } }));
    const tts = new FakeTts();
    const controller = makeController({ agent, tts });
    controller.sendTextQuery('Giỗ sắp tới');
    await flush();
    const messages = controller.state.get().messages;
    expect(messages).toHaveLength(3);
    expect(messages[1].sender).toBe('USER');
    expect(messages[1].text).toBe('Giỗ sắp tới');
    expect(messages[2].sender).toBe('ASSISTANT');
    expect(messages[2].payload.uiType).toBe('MEMORIAL_CARD');
    expect(controller.state.get().isProcessing).toBe(false);
    expect(tts.spokenLog).toHaveLength(0);
  });

  it('toggleTtsAutoRead: bật → persist prefs, phản hồi sau đó được TTS tự đọc', async () => {
    const agent = new FakeAgent(msg({ text: 'Câu trả lời', speechText: 'Câu trả lời để đọc' }));
    const tts = new FakeTts();
    const controller = makeController({ agent, tts });
    controller.toggleTtsAutoRead();
    expect(controller.prefs.get().ttsAutoRead).toBe(true);
    expect((JSON.parse(localStorage.getItem(STORAGE_KEYS.prefs) ?? '{}') as Partial<StoredPrefs>).ttsAutoRead).toBe(true);
    controller.sendTextQuery('Giỗ sắp tới');
    await flush();
    expect(tts.spokenLog).toEqual(['Câu trả lời để đọc']);
  });

  it('lưu & phục hồi hội thoại từ localStorage', async () => {
    const controller = makeController({ agent: new FakeAgent() });
    controller.sendTextQuery('Câu hỏi lưu hội thoại');
    await flush();
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.chat) ?? '[]') as ChatMessage[];
    expect(stored.some((m) => m.text === 'Câu hỏi lưu hội thoại')).toBe(true);
    const second = makeController({ agent: new FakeAgent() });
    expect(second.state.get().messages.some((m) => m.text === 'Câu hỏi lưu hội thoại')).toBe(true);
    expect(second.state.get().messages.length).toBeGreaterThanOrEqual(3);
  });

  it('chưa gắn agent: sendTextQuery trả lời chờ; attachAgent xong agent thật nhận truy vấn', async () => {
    const controller = createController(); // mặc định: agent chờ khởi động
    controller.sendTextQuery('Ai là Ông Cuội?');
    await flush();
    const messages = controller.state.get().messages;
    expect(messages).toHaveLength(3);
    expect(messages[2].text).toBe('Trợ lý đang khởi động, mời hỏi lại sau ít giây.');
    expect(controller.state.get().isProcessing).toBe(false);

    const agent = new FakeAgent(msg({ text: 'Ông Cuội chính là chú Ba' }));
    agent.isCloudGeminiConnected = true;
    attachAgent(controller, agent);
    expect(controller.state.get().isCloudGeminiConnected).toBe(true);
    controller.sendTextQuery('Ông Cuội là ai?');
    await flush();
    expect(agent.textQueries).toContain('Ông Cuội là ai?');
    expect(lastMessage(controller).text).toBe('Ông Cuội chính là chú Ba');
  });
});

describe('ChatViewModel — tương tác thẻ rich card', () => {
  it('onTetRsvpSelected: cập nhật payload thẻ + DB (persist qua repo mới)', async () => {
    const agent = new FakeAgent();
    const controller = makeController({ agent });
    const schedule = controller.repo.getTetSchedules()[0];
    agent.reply = msg({ text: 'Lịch chúc Tết', payload: { uiType: 'TET_RSVP_CARD', schedule } });
    controller.sendTextQuery('Lịch chúc Tết');
    await flush();
    controller.onTetRsvpSelected(controller.state.get().messages[2].id, schedule.id, 'DECLINED');

    const payload = controller.state.get().messages[2].payload;
    expect(payload.uiType).toBe('TET_RSVP_CARD');
    if (payload.uiType === 'TET_RSVP_CARD') {
      const mine = payload.schedule.participants.find((p) => p.memberId === 'm_anh_minh');
      expect(mine?.status).toBe('DECLINED');
    }
    // DB đã ghi; repo mới cùng localStorage vẫn thấy (persist)
    const reloaded = createLocalRepository().getTetSchedules().find((s) => s.id === schedule.id);
    expect(reloaded?.participants.some((p) => p.memberId === 'm_anh_minh' && p.status === 'DECLINED')).toBe(true);
  });

  it('onToggleSupportResolved: RESOLVED trong DB + payload refresh (chế độ admin thấy đủ 2)', async () => {
    const agent = new FakeAgent();
    const controller = makeController({ agent });
    agent.reply = msg({ text: 'Vòng tròn hỗ trợ', payload: { uiType: 'SUPPORT_CARD', requests: controller.repo.getSupportRequests(true) } });
    controller.sendTextQuery('Yêu cầu hỗ trợ');
    await flush();
    controller.onToggleSupportResolved(controller.state.get().messages[2].id, 'sup_1');

    expect(controller.repo.db.get().supportRequests.find((r) => r.id === 'sup_1')?.status).toBe('RESOLVED');
    const payload = controller.state.get().messages[2].payload;
    expect(payload.uiType).toBe('SUPPORT_CARD');
    if (payload.uiType === 'SUPPORT_CARD') {
      expect(payload.requests).toHaveLength(2);
      expect(payload.requests.find((r) => r.id === 'sup_1')?.status).toBe('RESOLVED');
    }
  });

  it('onConfirmWriteAction: 3 nhánh ghi DB + CONFIRMED + followUp + push Cloud', async () => {
    const cloud = new FakeCloud();
    const controller = makeController({ agent: new FakeAgent(), cloud });
    const agent = controller.agent as FakeAgent;

    // Nhánh 1 — CreateSupportRequest
    const idSupport = await sendConfirmCard(controller, agent, {
      kind: 'CreateSupportRequest',
      title: 'Cần người chở bà Mai đi khám',
      description: 'Ai ở TP.HCM rảnh sáng thứ Bảy giúp chở bà Mai đi khám.',
      visibility: 'ALL_CLAN',
      createdBy: 'm_anh_minh',
      createdByName: 'Ngô Đức Minh',
    });
    await controller.onConfirmWriteAction(idSupport);
    expect(controller.repo.db.get().supportRequests.some((r) => r.title === 'Cần người chở bà Mai đi khám')).toBe(true);
    expect(cloud.writes.some(([c]) => c === 'supportRequests')).toBe(true);
    const followSupport = lastMessage(controller);
    expect(followSupport.text).toBe('Đã lưu yêu cầu vào Vòng tròn hỗ trợ (Toàn chi họ):');
    expect(followSupport.speechText).toBe('Đã lưu thành công yêu cầu hỗ trợ Cần người chở bà Mai đi khám.');
    expect(followSupport.payload.uiType).toBe('SUPPORT_CARD');
    expect(followSupport.toolUsed).toBe('commit:support_requests');

    // Nhánh 2 — CreateTetSchedule
    const idTet = await sendConfirmCard(controller, agent, {
      kind: 'CreateTetSchedule',
      title: 'Tuyến Mùng 3',
      startTimeIso: '09:00 • Sáng Mùng 3 Tết',
      stops: ['Nhà Cô Út'],
      leaderName: 'Anh Minh',
    });
    await controller.onConfirmWriteAction(idTet);
    expect(controller.repo.db.get().tetSchedules.some((s) => s.title === 'Tuyến Mùng 3')).toBe(true);
    expect(cloud.writes.some(([c]) => c === 'tetSchedules')).toBe(true);
    expect(lastMessage(controller).text).toBe('Đã lưu tuyến lịch chúc Tết mới vào sổ lịch chi họ:');
    expect(lastMessage(controller).payload.uiType).toBe('TET_RSVP_CARD');

    // Nhánh 3 — UpsertMember
    const idMember = await sendConfirmCard(controller, agent, {
      kind: 'UpsertMember',
      existingMemberId: null,
      fullName: 'Ngô Gia Bảo',
      aliases: ['Bảo'],
      generation: 5,
      phone: '0912998877',
      location: 'Hà Đông, Hà Nội',
      occupation: 'Sinh viên',
      isDeceased: false,
      memorialInfo: null,
    });
    await controller.onConfirmWriteAction(idMember);
    const member = controller.repo.db.get().members.find((m) => m.fullName === 'Ngô Gia Bảo');
    expect(member?.phone).toBe('0912998877');
    expect(member?.zaloLink).toBe('https://zalo.me/0912998877');
    expect(cloud.writes.some(([c, id]) => c === 'members' && id === member?.id)).toBe(true);
    const followMember = lastMessage(controller);
    expect(followMember.payload.uiType).toBe('MEMBER_CARD');

    // Thẻ xác nhận cuối chuyển CONFIRMED + ghi chú kết quả nguyên văn
    const confirmPayload = controller.state.get().messages.find((m) => m.id === idMember)?.payload;
    if (confirmPayload?.uiType === 'CONFIRM_WRITE_CARD') {
      expect(confirmPayload.state).toBe('CONFIRMED');
      expect(confirmPayload.resultNote).toBe('Đã xác nhận và ghi vào cơ sở dữ liệu.');
    }
  });

  it('onCancelWriteAction: CANCELLED + không đổi DB', async () => {
    const controller = makeController({ agent: new FakeAgent() });
    const agent = controller.agent as FakeAgent;
    const id = await sendConfirmCard(controller, agent, {
      kind: 'CreateSupportRequest',
      title: 'Yêu cầu bị hủy',
      description: 'Không ghi vào DB',
      visibility: 'ALL_CLAN',
      createdBy: 'm_anh_minh',
      createdByName: 'Ngô Đức Minh',
    });
    const before = controller.repo.db.get().supportRequests.length;
    controller.onCancelWriteAction(id);
    const payload = controller.state.get().messages.find((m) => m.id === id)?.payload;
    if (payload?.uiType === 'CONFIRM_WRITE_CARD') {
      expect(payload.state).toBe('CANCELLED');
      expect(payload.resultNote).toBe('Đã hủy thao tác. Không có dữ liệu nào bị thay đổi.');
    }
    expect(controller.repo.db.get().supportRequests).toHaveLength(before);
    expect(controller.state.get().messages).toHaveLength(3); // hủy không sinh tin nhắn followUp
  });
});

describe('ChatViewModel — ghi âm giọng nói', () => {
  it('beginVoiceRecording → tts.stop; finishVoiceRecording dùng transcript gửi processTextQuery, bubble thoại .m4a', async () => {
    const recorder = new FakeRecorder();
    const tts = new FakeTts();
    const recognizer = new FakeRecognizer();
    recognizer.transcript = 'Giỗ sắp tới';
    const agent = new FakeAgent(msg({ text: 'Đây là danh sách giỗ sắp tới' }));
    const controller = makeController({ agent, recorder, tts, recognizer });

    await expect(controller.beginVoiceRecording()).resolves.toBe(true);
    expect(tts.stopCount).toBeGreaterThanOrEqual(1);
    recorder.stoppedAudio = { blob: new Blob(['audio']), durationMillis: 1200, mimeType: 'audio/mp4', sizeBytes: 5 };
    await controller.finishVoiceRecording();

    const messages = controller.state.get().messages;
    expect(messages.some((m) => m.sender === 'USER' && m.text === 'Tin nhắn thoại (1.2s • .m4a)')).toBe(true);
    expect(agent.textQueries).toEqual(['Giỗ sắp tới']);
    expect(agent.voiceAudios).toHaveLength(0);
    expect(controller.state.get().isProcessing).toBe(false);
  });

  it('transcript rỗng → FakeAgent.processVoiceAudio được gọi thay thế', async () => {
    const recorder = new FakeRecorder();
    const agent = new FakeAgent();
    const controller = makeController({ agent, recorder, tts: new FakeTts(), recognizer: new FakeRecognizer() });
    await controller.beginVoiceRecording();
    recorder.stoppedAudio = { blob: new Blob(['audio']), durationMillis: 900, mimeType: 'audio/mp4', sizeBytes: 5 };
    await controller.finishVoiceRecording();
    expect(agent.voiceAudios).toHaveLength(1);
    expect(agent.textQueries).toHaveLength(0);
  });

  it('thất bại/từ chối micro → đúng 2 thông báo nguyên văn', async () => {
    const failed = new FakeRecorder();
    failed.startResult = false;
    failed.failWith = 'failed';
    const c1 = makeController({ recorder: failed });
    await expect(c1.beginVoiceRecording()).resolves.toBe(false);
    expect(c1.state.get().notice).toBe('Không thể khởi động Micro ghi âm trên thiết bị này.');

    const denied = new FakeRecorder();
    denied.startResult = false;
    denied.failWith = 'denied';
    const c2 = makeController({ recorder: denied });
    await expect(c2.beginVoiceRecording()).resolves.toBe(false);
    expect(c2.state.get().notice).toBe('Cần quyền Micro để ghi âm giọng nói. Bạn vẫn có thể nhập câu hỏi bên dưới.');
  });

  it('finishVoiceRecording khi không ghi âm → không crash, không thêm tin nhắn', async () => {
    const controller = makeController();
    await expect(controller.finishVoiceRecording()).resolves.toBeUndefined();
    expect(controller.state.get().messages).toHaveLength(1);
  });
});

describe('ChatViewModel — thao tác trực tiếp từ tab khác', () => {
  it('addMemberDirectly: +1 member +1 relationship, notice nguyên văn, persist qua repo mới', () => {
    const cloud = new FakeCloud();
    const controller = makeController({ cloud });
    controller.addMemberDirectly({
      fullName: 'Ngô Minh Khang',
      aliasesText: 'Khang, Bé Khang',
      generation: 5,
      phone: '',
      location: 'Hải Phòng',
      occupation: 'Học sinh',
      isDeceased: false,
      lunarDay: null,
      lunarMonth: null,
      relatedMemberId: 'm_anh_minh',
      relationType: 'FATHER',
    });
    const db = controller.repo.db.get();
    expect(db.members).toHaveLength(11);
    expect(db.relationships).toHaveLength(13);
    const added = db.members.find((m) => m.fullName === 'Ngô Minh Khang');
    expect(added?.aliases).toEqual(['Khang', 'Bé Khang']);
    expect(db.relationships.some((r) => r.fromMemberId === added?.id && r.toMemberId === 'm_anh_minh' && r.relationType === 'FATHER')).toBe(true);
    expect(controller.state.get().notice).toBe('Đã thêm Ngô Minh Khang vào sơ đồ gia phả.');
    expect(cloud.writes.filter(([c]) => c === 'members')).toHaveLength(1);
    expect(cloud.writes.filter(([c]) => c === 'relationships')).toHaveLength(1);
    expect(createLocalRepository().db.get().members.some((m) => m.fullName === 'Ngô Minh Khang')).toBe(true);
  });

  it('updateMemberDirectly: giữ id, quan hệ và metadata ngoài form; lưu cloud và làm mới hồ sơ đang hoạt động', () => {
    const cloud = new FakeCloud();
    const controller = makeController({ cloud });
    const original = controller.repo.db.get().members.find((m) => m.id === 'm_anh_minh');
    expect(original).toBeDefined();
    if (!original) return;
    const relationshipsBefore = controller.repo.db.get().relationships;

    controller.updateMemberDirectly('m_anh_minh', {
      fullName: 'Ngô Đức Minh mới',
      aliasesText: 'Minh mới, Anh Minh',
      generation: 5,
      phone: '0912345678',
      location: 'Hà Nội',
      occupation: 'Kỹ sư',
      isDeceased: false,
      lunarDay: null,
      lunarMonth: null,
      relatedMemberId: null,
      relationType: null,
    });

    const updated = controller.repo.db.get().members.find((m) => m.id === original.id);
    expect(updated).toMatchObject({
      id: original.id,
      fullName: 'Ngô Đức Minh mới',
      aliases: ['Minh mới', 'Anh Minh'],
      generation: 5,
      phone: '0912345678',
      location: 'Hà Nội',
      occupation: 'Kỹ sư',
      avatarUrl: original.avatarUrl,
      facebookLink: original.facebookLink,
      mentorTags: original.mentorTags,
      isMentorAvailable: original.isMentorAvailable,
    });
    expect(controller.repo.db.get().relationships).toEqual(relationshipsBefore);
    expect(controller.state.get().activeMember?.fullName).toBe('Ngô Đức Minh mới');
    expect(controller.state.get().notice).toBe('Đã cập nhật hồ sơ Ngô Đức Minh mới.');
    expect(cloud.writes).toContainEqual(['members', original.id]);
    expect(createLocalRepository().db.get().members.find((m) => m.id === original.id)?.fullName).toBe('Ngô Đức Minh mới');
  });

  it('createTetScheduleDirectly / createSupportRequestDirectly / updateTetRsvpDirect / toggleSupportResolvedDirect / selectActiveMember', async () => {
    const cloud = new FakeCloud();
    const controller = makeController({ agent: new FakeAgent(), cloud });
    const agent = controller.agent as FakeAgent;

    controller.createTetScheduleDirectly('Tuyến chiều 30 Tết', '', 'Nhà Chú Ba, Nhà Cô Út', '');
    const created = controller.repo.getTetSchedules().find((s) => s.title === 'Tuyến chiều 30 Tết');
    expect(created).toBeDefined();
    if (!created) return;
    expect(created.stops).toEqual(['Nhà Chú Ba', 'Nhà Cô Út']);
    expect(created.startTimeIso).toBe('08:00 • Sáng Mùng 1 Tết');
    expect(created.leaderName).toBe('Ngô Đức Minh'); // fallback activeMember
    expect(controller.state.get().notice).toBe('Đã lưu tuyến lịch chúc Tết "Tuyến chiều 30 Tết".');
    expect(cloud.writes.some(([c, id]) => c === 'tetSchedules' && id === created.id)).toBe(true);

    // Thẻ TET_RSVP_CARD mở khớp scheduleId được đồng bộ khi updateTetRsvpDirect
    agent.reply = msg({ text: 'Lịch chúc Tết', payload: { uiType: 'TET_RSVP_CARD', schedule: created } });
    controller.sendTextQuery('Lịch chúc Tết');
    await flush();
    controller.updateTetRsvpDirect(created.id, 'JOINED');
    const cardPayload = controller.state.get().messages[2].payload;
    if (cardPayload.uiType === 'TET_RSVP_CARD') {
      expect(cardPayload.schedule.participants.some((p) => p.memberId === 'm_anh_minh' && p.status === 'JOINED')).toBe(true);
    }
    expect(controller.repo.getTetSchedules().find((s) => s.id === created.id)?.participants.some((p) => p.memberId === 'm_anh_minh')).toBe(true);
    expect(cloud.writes.some(([c, id]) => c === 'tetSchedules' && id === created.id)).toBe(true);

    controller.createSupportRequestDirectly('Cần xe đưa bà Mai đi khám', '', 'ALL_CLAN');
    expect(controller.state.get().notice).toBe('Đã đăng yêu cầu Vòng tròn hỗ trợ.');
    const sup = controller.repo.getSupportRequests(true).find((r) => r.title === 'Cần xe đưa bà Mai đi khám');
    expect(sup?.createdBy).toBe('m_anh_minh');
    expect(sup?.createdByName).toBe('Ngô Đức Minh');
    expect(sup?.description).toBe('Cần xe đưa bà Mai đi khám'); // mô tả rỗng → dùng tiêu đề
    expect(cloud.writes.some(([c, id]) => c === 'supportRequests' && sup !== undefined && id === sup.id)).toBe(true);

    agent.reply = msg({ text: 'Vòng tròn hỗ trợ', payload: { uiType: 'SUPPORT_CARD', requests: controller.repo.getSupportRequests(true) } });
    controller.sendTextQuery('Yêu cầu hỗ trợ');
    await flush();
    controller.toggleSupportResolvedDirect('sup_2');
    expect(controller.repo.db.get().supportRequests.find((r) => r.id === 'sup_2')?.status).toBe('RESOLVED');
    expect(cloud.writes.some(([c, id]) => c === 'supportRequests' && id === 'sup_2')).toBe(true);
    const supportPayload = lastMessage(controller).payload;
    if (supportPayload.uiType === 'SUPPORT_CARD') {
      expect(supportPayload.requests.find((r) => r.id === 'sup_2')?.status).toBe('RESOLVED');
    }

    // selectActiveMember → state + persist prefs.activeMemberId
    const mai = controller.repo.db.get().members.find((m) => m.id === 'm_co_ut');
    expect(mai).toBeDefined();
    if (mai) controller.selectActiveMember(mai);
    expect(controller.state.get().activeMember?.id).toBe('m_co_ut');
    expect(controller.prefs.get().activeMemberId).toBe('m_co_ut');
    expect((JSON.parse(localStorage.getItem(STORAGE_KEYS.prefs) ?? '{}') as Partial<StoredPrefs>).activeMemberId).toBe('m_co_ut');
  });
});

describe('ChatViewModel — điều hướng, hồ sơ & tài khoản Cloud', () => {
  it('askAiFromOtherTab / selectTab / các cờ hồ sơ / notify', async () => {
    const agent = new FakeAgent();
    const controller = makeController({ agent });
    controller.askAiFromOtherTab('Tìm Ngô Minh Khang');
    expect(controller.state.get().tab).toBe('CHAT');
    await flush();
    expect(agent.textQueries).toEqual(['Tìm Ngô Minh Khang']);

    controller.selectTab('TREE');
    expect(controller.state.get().tab).toBe('TREE');

    expect(controller.state.get().isAdminOrElder).toBe(true);
    controller.toggleAdminOrElder();
    expect(controller.state.get().isAdminOrElder).toBe(false);
    controller.toggleAdminOrElder();

    controller.setProfileSheetVisible(true);
    expect(controller.state.get().showProfileSheet).toBe(true);
    expect(controller.state.get().showAiNoticeBanner).toBe(true);
    controller.dismissAiNoticeBanner();
    expect(controller.state.get().showAiNoticeBanner).toBe(false);

    controller.notify('Thông báo thử');
    expect(controller.state.get().notice).toBe('Thông báo thử');
    controller.clearNotice();
    expect(controller.state.get().notice).toBeNull();

    controller.toggleLargeTextMode();
    expect(controller.prefs.get().largeTextMode).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--ts')).toBe('1.18');
    controller.setTheme('dark');
    expect(controller.prefs.get().theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('đăng nhập email/đăng ký: validate mật khẩu <6 và thông báo thành công nguyên văn', async () => {
    const controller = makeController();
    await controller.signInWithEmail('', 'matkhau_dai');
    expect(controller.state.get().notice).toBe('Vui lòng nhập email hợp lệ và mật khẩu tối thiểu 6 ký tự.');
    await controller.signInWithEmail('chu@ngotoc.vn', '12345');
    expect(controller.state.get().notice).toBe('Vui lòng nhập email hợp lệ và mật khẩu tối thiểu 6 ký tự.');
    await controller.signInWithEmail('chu@ngotoc.vn', 'matkhau6so');
    expect(controller.state.get().notice).toBe('Đã đăng nhập chu@ngotoc.vn.');
    await controller.registerWithEmail('moi@ngotoc.vn', 'matkhau6so', 'Thành viên mới');
    expect(controller.state.get().notice).toBe('Đã tạo tài khoản moi@ngotoc.vn.');
  });

  it('Google sign-in → notice + cloud.start(true); signOut → cloud.stop; đồng bộ seed lên Cloud', async () => {
    const auth = new FakeAuth();
    const cloud = new FakeCloud();
    const controller = makeController({ auth, cloud });
    await controller.signInWithGoogle();
    expect(controller.state.get().notice).toBe('Đã đăng nhập tài khoản Ngô Đức Minh.');
    expect(controller.state.get().auth.isSignedIn).toBe(true);
    expect(controller.state.get().isAdminOrElder).toBe(true);
    expect(cloud.starts).toEqual([true]);

    cloud.seedCount = ok(3);
    await controller.syncSeedDataToCloud();
    expect(controller.state.get().notice).toBe('Đã đồng bộ 3 bản ghi gia phả lên Cloud Firestore.');
    cloud.seedCount = ok(0);
    await controller.syncSeedDataToCloud();
    expect(controller.state.get().notice).toBe('Cloud Firestore đã có dữ liệu và đang đồng bộ tự động.');

    await controller.signOutAccount();
    expect(cloud.stops).toBeGreaterThanOrEqual(1);
    expect(controller.state.get().notice).toBe('Đã đăng xuất tài khoản Cloud.');
  });

  it('chế độ cục bộ (cloud mặc định no-op): đồng bộ → thông báo chưa kết nối', async () => {
    const controller = createController();
    await controller.syncSeedDataToCloud();
    expect(controller.state.get().notice).toBe('Chế độ cục bộ chưa kết nối Cloud Firestore.');
  });
});
