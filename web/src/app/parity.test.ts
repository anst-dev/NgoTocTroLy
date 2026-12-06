/**
 * Parity tests — port của app/src/test/java/com/example/NgoTocFunctionalTest.kt sang Web.
 * Chạy với MÃ THẬT: LocalRepository + LocalAgent (placeholder) + Controller.
 * Chỉ dùng fake cho nền tảng: micro (Push-to-Talk), TTS, nhận diện giọng nói, Auth, Cloud.
 * Không fake timers — localAgent có delay thật 280/300ms, chờ bằng vi.waitFor.
 */
import { createLocalAgent } from '../agent/localAgent';
import { createLocalRepository } from '../data/localRepository';
import { buildTreeLayout } from '../domain/treeLayout';
import type { ChatMessage, Collection, RichCardPayload, UiType } from '../domain/types';
import { createStore, type Store } from '../lib/store';
import { ok, type Result } from '../lib/utils';
import type {
  AddMemberInput,
  ClanAuthRepository,
  ClanAuthState,
  CloudSync,
  Controller,
  RecordFailure,
  RecordedAudio,
  SpeechRecognizer,
  SpeechSynthesizer,
  VoiceRecorder,
} from './contracts';
import { createController } from './controller';
import { describe, expect, it, vi } from 'vitest';

// ───────────── Fake doubles cho nền tảng (bản web của các Fake trong Kotlin test) ─────────────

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

class FakeRecorder implements VoiceRecorder {
  isRecording = primitiveStore(false);
  amplitude = primitiveStore(0);
  elapsedMillis = primitiveStore(0);
  lastFailure: RecordFailure = null;
  async startRecording(): Promise<boolean> {
    this.isRecording.set(true);
    this.amplitude.set(0.65);
    this.elapsedMillis.set(1800);
    return true;
  }
  async stopRecording(): Promise<RecordedAudio | null> {
    if (!this.isRecording.get()) return null;
    this.isRecording.set(false);
    this.amplitude.set(0);
    return {
      blob: new Blob([new Uint8Array(2048)], { type: 'audio/mp4' }),
      durationMillis: 1800,
      mimeType: 'audio/mp4',
      sizeBytes: 2048,
    };
  }
  cancelRecording(): void {
    this.isRecording.set(false);
    this.amplitude.set(0);
    this.elapsedMillis.set(0);
  }
}

class FakeTts implements SpeechSynthesizer {
  isSpeaking = primitiveStore(false);
  speakingMessageId = primitiveStore<string | null>(null);
  spokenLog: Array<[string, string]> = [];
  speak(text: string, messageId: string): void {
    this.spokenLog.push([messageId, text]);
    this.isSpeaking.set(true);
    this.speakingMessageId.set(messageId);
  }
  toggleSpeak(text: string, messageId: string): void {
    if (this.isSpeaking.get() && this.speakingMessageId.get() === messageId) this.stop();
    else this.speak(text, messageId);
  }
  stop(): void {
    this.isSpeaking.set(false);
    this.speakingMessageId.set(null);
  }
  shutdown(): void {
    this.stop();
  }
}

class FakeRecognizer implements SpeechRecognizer {
  isAvailable = true;
  transcript = '';
  begin(): void {}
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
    role: 'ADMIN_ELDER',
    isBusy: false,
    errorMessage: null,
  });
  async signInWithGoogle(): Promise<Result<ClanAuthState>> {
    const next: ClanAuthState = { ...this.auth.get(), isSignedIn: true, uid: 'uid_parity', email: 'elder@ngotoc.vn', displayName: 'Bô lão chi họ Ngô' };
    this.auth.set(next);
    return ok(next);
  }
  async signInWithEmailPassword(email: string, _password: string): Promise<Result<ClanAuthState>> {
    const next: ClanAuthState = { ...this.auth.get(), isSignedIn: true, uid: 'uid_parity', email };
    this.auth.set(next);
    return ok(next);
  }
  async registerWithEmailPassword(email: string, _password: string, _displayName: string): Promise<Result<ClanAuthState>> {
    return this.signInWithEmailPassword(email, '');
  }
  async signOut(): Promise<void> {
    this.auth.set({ isSignedIn: false, uid: null, email: null, displayName: null });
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
    return ok(0);
  }
}

// ───────────── Dụng cụ ─────────────

/** Mỗi test = 1 bộ mã thật mới (tương đương @Before của Kotlin). */
function makeParity(): { controller: Controller; recorder: FakeRecorder; tts: FakeTts; recognizer: FakeRecognizer } {
  const repo = createLocalRepository();
  const recorder = new FakeRecorder();
  const tts = new FakeTts();
  const recognizer = new FakeRecognizer();
  const controller = createController({
    repo,
    agent: createLocalAgent(repo),
    recorder,
    tts,
    recognizer,
    auth: new FakeAuth(),
    cloud: new FakeCloud(),
  });
  return { controller, recorder, tts, recognizer };
}

/** Chờ luồng xử lý AI (delay thật 280/300ms của localAgent) hoàn tất. */
const waitProcessed = (controller: Controller): Promise<void> =>
  vi.waitFor(() => {
    expect(controller.state.get().isProcessing).toBe(false);
  }, { timeout: 4000, interval: 50 });

const lastMessage = (controller: Controller): ChatMessage =>
  controller.state.get().messages[controller.state.get().messages.length - 1];

const findMessage = (controller: Controller, id: string): ChatMessage => {
  const found = controller.state.get().messages.find((m) => m.id === id);
  if (!found) throw new Error(`Không tìm thấy tin nhắn ${id}`);
  return found;
};

/** Khẳng định đúng kiểu thẻ rồi trả payload đã thu hẹp kiểu (thay `as RichCardPayload.X` của Kotlin). */
function expectPayload<T extends UiType>(message: ChatMessage, uiType: T): Extract<RichCardPayload, { uiType: T }> {
  expect(message.payload.uiType).toBe(uiType);
  return message.payload as Extract<RichCardPayload, { uiType: T }>;
}

// ───────────── Test ─────────────

describe('Parity NgoTocFunctionalTest.kt — repo + localAgent + controller thật', () => {
  it('03_quickChip_upcomingMemorials_returnsMemorialCardWithLunarAndSolarDates', async () => {
    const { controller } = makeParity();
    controller.sendTextQuery('Giỗ sắp tới');
    await waitProcessed(controller);

    const lastMsg = lastMessage(controller);
    expect(lastMsg.isSampleAiOutput).toBe(true);
    const payload = expectPayload(lastMsg, 'MEMORIAL_CARD');
    expect(payload.memorials.length).toBeGreaterThan(0);
    const first = payload.memorials[0];
    expect(first.lunarDateText).toContain('Âm lịch');
    expect(first.solarDateText).toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(first.daysRemaining).toBeGreaterThanOrEqual(0);
    expect(first.member.memorialInfo?.graveLat).not.toBeNull();
    expect(first.member.memorialInfo?.graveLng).not.toBeNull();
  });

  it('04_memberLookup_matchesAliasAndUpdatesKinshipByActiveMember', async () => {
    const { controller } = makeParity();
    // Đang đóng vai Anh Minh (Đời 4) -> tìm "Ông Cuội" (biệt danh của Chú Ba - Đời 3)
    controller.sendTextQuery('Tìm Ông Cuội');
    await waitProcessed(controller);

    const card1 = expectPayload(lastMessage(controller), 'MEMBER_CARD');
    expect(card1.memberWithRelation.member.fullName).toBe('Ngô Văn An');
    expect(card1.memberWithRelation.member.phone).toBe('0912345603');
    expect(card1.memberWithRelation.suggestedAddressing).toContain('Chú Ba');

    // Đổi danh tính sang Bác Cả (Đời 3) -> tìm Cháu Lan (Đời 5)
    const bacCa = controller.repo.db.get().members.find((m) => m.id === 'm_bac_ca');
    if (!bacCa) throw new Error('Thiếu thành viên m_bac_ca trong seed');
    controller.selectActiveMember(bacCa);
    controller.sendTextQuery('Số điện thoại Cháu Lan kế toán');
    await waitProcessed(controller);

    const card2 = expectPayload(lastMessage(controller), 'MEMBER_CARD');
    expect(card2.memberWithRelation.member.fullName).toBe('Ngô Thị Lan');
    expect(card2.memberWithRelation.suggestedAddressing).toContain('Cháu');
  });

  it('05_antiHallucination_unknownMemberDoesNotFabricateData', async () => {
    const { controller } = makeParity();
    controller.sendTextQuery('Số điện thoại của Ngô Không Tồn Tại 999');
    await waitProcessed(controller);

    const reply = lastMessage(controller);
    expect(reply.payload.uiType).toBe('TEXT');
    expect(reply.text).toContain('Chưa tìm thấy');
  });

  it('06_tetSchedule_getAndRsvpJoinDeclinedPersistsToDb', async () => {
    const { controller } = makeParity();
    controller.sendTextQuery('Lịch chúc Tết');
    await waitProcessed(controller);

    const msg = lastMessage(controller);
    const schedule = expectPayload(msg, 'TET_RSVP_CARD').schedule;
    const activeMember = controller.state.get().activeMember;
    if (!activeMember) throw new Error('Thiếu thành viên đang chọn');

    // Chuyển sang Bận (DECLINED)
    controller.onTetRsvpSelected(msg.id, schedule.id, 'DECLINED');

    const updatedSchedule = expectPayload(findMessage(controller, msg.id), 'TET_RSVP_CARD').schedule;
    expect(updatedSchedule.participants.find((p) => p.memberId === activeMember.id)?.status).toBe('DECLINED');
    // Kiểm tra đã ghi bền vững xuống DB (Store + localStorage)
    const persisted = controller.repo.db.get().tetSchedules.find((s) => s.id === schedule.id);
    expect(persisted?.participants.some((p) => p.memberId === activeMember.id && p.status === 'DECLINED')).toBe(true);
    const reloaded = createLocalRepository().getTetSchedules().find((s) => s.id === schedule.id);
    expect(reloaded?.participants.some((p) => p.memberId === activeMember.id && p.status === 'DECLINED')).toBe(true);
  });

  it('07_mentorSearch_filtersByTopicAndExcludesUnavailableOrDeceased', async () => {
    const { controller } = makeParity();
    controller.sendTextQuery('Tìm Mentor xây dựng');
    await waitProcessed(controller);

    const payload = expectPayload(lastMessage(controller), 'MENTOR_LIST_CARD');
    expect(payload.mentors.length).toBeGreaterThan(0);
    expect(payload.mentors.every((m) => !m.isDeceased && m.isMentorAvailable)).toBe(true);
    expect(payload.mentors.some((m) => m.fullName === 'Ngô Văn An')).toBe(true);
  });

  it('08_historyStory_mandatoryNgoTocAttributionAndTier1Isolation', async () => {
    const { controller } = makeParity();
    controller.sendTextQuery('Nghe lịch sử họ Ngô');
    await waitProcessed(controller);

    const story = expectPayload(lastMessage(controller), 'HISTORY_STORY_CARD');
    expect(story.sourceAttribution).toBe('Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)');
    expect(story.knowledge.sourceUrl.startsWith('https://ngotoc.vn/')).toBe(true);

    // Tầng 1 không bao giờ trả về dữ liệu riêng tư Tầng 2 (SĐT, tên nội bộ)
    expect(controller.repo.searchNgoTocHistory('0912345603')).toHaveLength(0);

    // Truy vấn theo chuyên mục Di tích Đường Lâm
    controller.sendTextQuery('Di tích đền thờ Đường Lâm');
    await waitProcessed(controller);
    const diTich = expectPayload(lastMessage(controller), 'HISTORY_STORY_CARD');
    expect(diTich.knowledge.category).toBe('DI_TICH');
  });

  it('09_supportRequests_privacyVisibilityAndStatusToggle', async () => {
    const { controller } = makeParity();

    // Admin/Elder bật -> thấy cả ALL_CLAN và CORE_ELDERS_ONLY
    expect(controller.state.get().isAdminOrElder).toBe(true);
    controller.sendTextQuery('Xem vòng tròn hỗ trợ');
    await waitProcessed(controller);
    const adminMsg = lastMessage(controller);
    const adminList = expectPayload(adminMsg, 'SUPPORT_CARD').requests;
    expect(adminList.some((r) => r.visibility === 'CORE_ELDERS_ONLY')).toBe(true);
    expect(adminList.some((r) => r.visibility === 'ALL_CLAN')).toBe(true);

    // Đánh dấu hoàn thành mục đầu tiên
    const firstId = adminList[0].id;
    controller.onToggleSupportResolved(adminMsg.id, firstId);
    const toggledList = expectPayload(findMessage(controller, adminMsg.id), 'SUPPORT_CARD').requests;
    expect(toggledList.find((r) => r.id === firstId)?.status).toBe('RESOLVED');

    // Tắt quyền Bô lão/Admin -> chỉ thấy ALL_CLAN
    controller.toggleAdminOrElder();
    expect(controller.state.get().isAdminOrElder).toBe(false);
    controller.sendTextQuery('Xem vòng tròn hỗ trợ');
    await waitProcessed(controller);
    const memberList = expectPayload(lastMessage(controller), 'SUPPORT_CARD').requests;
    expect(memberList.every((r) => r.visibility === 'ALL_CLAN')).toBe(true);
  });

  it('10_humanInTheLoop_confirmAndCancelForSupportTetAndMemberWrites', async () => {
    const { controller } = makeParity();
    const initialSupportCount = controller.repo.db.get().supportRequests.length;
    const initialTetCount = controller.repo.db.get().tetSchedules.length;
    const initialMemberCount = controller.repo.db.get().members.length;

    // A. Tạo yêu cầu hỗ trợ -> phải trả CONFIRM_WRITE_CARD, chưa ghi DB
    controller.sendTextQuery('Tạo yêu cầu hỗ trợ chỉ bô lão: Sửa cổng Từ đường');
    await waitProcessed(controller);
    const supportDraftMsg = lastMessage(controller);
    expectPayload(supportDraftMsg, 'CONFIRM_WRITE_CARD');
    expect(controller.repo.db.get().supportRequests).toHaveLength(initialSupportCount);

    // Bấm Hủy -> DB không đổi
    controller.onCancelWriteAction(supportDraftMsg.id);
    const cancelled = expectPayload(findMessage(controller, supportDraftMsg.id), 'CONFIRM_WRITE_CARD');
    expect(cancelled.state).toBe('CANCELLED');
    expect(controller.repo.db.get().supportRequests).toHaveLength(initialSupportCount);

    // B. Tạo lịch chúc Tết mới -> bấm Xác nhận lưu -> ghi DB và hiển thị TET_RSVP_CARD
    controller.sendTextQuery('Tạo lịch chúc Tết sáng Mùng 3 nhánh Nghệ An');
    await waitProcessed(controller);
    const tetDraftMsg = lastMessage(controller);
    expectPayload(tetDraftMsg, 'CONFIRM_WRITE_CARD');
    expect(controller.repo.db.get().tetSchedules).toHaveLength(initialTetCount);

    await controller.onConfirmWriteAction(tetDraftMsg.id);
    expect(controller.repo.db.get().tetSchedules).toHaveLength(initialTetCount + 1);
    expect(lastMessage(controller).payload.uiType).toBe('TET_RSVP_CARD');

    // C. Thêm thành viên mới -> bấm Xác nhận lưu -> ghi DB và tra cứu lại được ngay
    controller.sendTextQuery('Thêm thành viên: Ngô Gia Bảo, 0912998877');
    await waitProcessed(controller);
    const memberDraftMsg = lastMessage(controller);
    expectPayload(memberDraftMsg, 'CONFIRM_WRITE_CARD');
    expect(controller.repo.db.get().members).toHaveLength(initialMemberCount);

    await controller.onConfirmWriteAction(memberDraftMsg.id);
    expect(controller.repo.db.get().members).toHaveLength(initialMemberCount + 1);
    const saved = expectPayload(lastMessage(controller), 'MEMBER_CARD').memberWithRelation;
    expect(saved.member.fullName).toBe('Ngô Gia Bảo');
    expect(saved.member.phone).toBe('0912998877');
  });

  it('11_voicePushToTalk_andTtsSyncWorkflow', async () => {
    const { controller, recorder, tts } = makeParity();

    // Bật tự động đọc TTS -> gửi tin nhắn -> TTS phải tự động đọc phản hồi
    controller.toggleTtsAutoRead();
    expect(controller.prefs.get().ttsAutoRead).toBe(true);
    controller.sendTextQuery('Giỗ sắp tới');
    await waitProcessed(controller);
    expect(tts.spokenLog.length).toBeGreaterThan(0);

    // Bắt đầu ghi âm Push-to-Talk -> phải dừng TTS đang đọc
    await expect(controller.beginVoiceRecording()).resolves.toBe(true);
    expect(recorder.isRecording.get()).toBe(true);
    expect(tts.isSpeaking.get()).toBe(false);

    // Thả nút ghi âm -> tệp .m4a được gửi đi và nhận phản hồi minh bạch (không bịa phiên âm)
    await controller.finishVoiceRecording();
    await waitProcessed(controller);
    expect(recorder.isRecording.get()).toBe(false);
    const voiceReply = lastMessage(controller);
    expect(voiceReply.text).toContain('.m4a');
    expect(voiceReply.text).toContain('Firebase AI Logic');
    expect(voiceReply.isSampleAiOutput).toBe(true);

    // Tắt TTS -> dừng đọc ngay lập tức
    controller.toggleTtsAutoRead();
    expect(controller.prefs.get().ttsAutoRead).toBe(false);
    expect(tts.speakingMessageId.get()).toBeNull();

    // Bật chế độ chữ lớn cho người lớn tuổi
    expect(controller.prefs.get().largeTextMode).toBe(false);
    controller.toggleLargeTextMode();
    expect(controller.prefs.get().largeTextMode).toBe(true);
  });

  it('12_familyTreeLayoutEngine_placesAllGenerationsSpousesAndParentChildLinks', () => {
    const { controller } = makeParity();
    const db = controller.repo.db.get();
    const layout = buildTreeLayout(db.members, db.relationships);

    expect(layout.nodes).toHaveLength(db.members.length);
    expect(layout.nodes).toHaveLength(10);
    expect(layout.generationBands).toHaveLength(5); // Đời 1 -> Đời 5
    expect(layout.spouseLinks.length).toBeGreaterThanOrEqual(1); // Ông Nội - Bà Nội
    expect(layout.parentChildLinks.length).toBeGreaterThanOrEqual(8);

    // Các đời trên luôn có tọa độ Y nhỏ hơn đời dưới
    const yByGen = Object.fromEntries(layout.generationBands.map((band) => [band.generation, band.y]));
    expect(yByGen[1]).toBeLessThan(yByGen[2]);
    expect(yByGen[2]).toBeLessThan(yByGen[3]);
    expect(yByGen[3]).toBeLessThan(yByGen[4]);
    expect(yByGen[4]).toBeLessThan(yByGen[5]);
  });

  it('13_nonChatVisualUi_directMemberTetSupportCrudAndTabSwitchSync', async () => {
    const { controller } = makeParity();

    // Chuyển sang tab Sơ đồ cây & thêm thành viên trực tiếp nối nhánh cha là Anh Minh
    controller.selectTab('TREE');
    expect(controller.state.get().tab).toBe('TREE');

    const beforeMembers = controller.repo.db.get().members.length;
    const beforeRels = controller.repo.db.get().relationships.length;
    const input: AddMemberInput = {
      fullName: 'Ngô Minh Khang',
      aliasesText: 'Bé Khang',
      generation: 5,
      phone: '0988776655',
      location: 'Hà Nội',
      occupation: 'Học sinh',
      isDeceased: false,
      lunarDay: null,
      lunarMonth: null,
      relatedMemberId: 'm_anh_minh',
      relationType: 'FATHER',
    };
    controller.addMemberDirectly(input);
    expect(controller.repo.db.get().members).toHaveLength(beforeMembers + 1);
    expect(controller.repo.db.get().relationships).toHaveLength(beforeRels + 1);

    // Chuyển sang tab Chi họ & tạo trực tiếp lịch Tết + yêu cầu hỗ trợ + bấm RSVP
    controller.selectTab('DIRECTORY');
    expect(controller.state.get().tab).toBe('DIRECTORY');

    const beforeTet = controller.repo.db.get().tetSchedules.length;
    controller.createTetScheduleDirectly('Tuyến chúc Tết sáng Mùng 3', '08:00 • Mùng 3 Tết', 'Nhà Chú Ba, Nhà Cô Út', 'Anh Minh');
    expect(controller.repo.db.get().tetSchedules).toHaveLength(beforeTet + 1);

    const createdTet = controller.repo.db.get().tetSchedules.find((s) => s.title === 'Tuyến chúc Tết sáng Mùng 3');
    if (!createdTet) throw new Error('Thiếu lịch Tết vừa tạo');
    controller.updateTetRsvpDirect(createdTet.id, 'JOINED');
    const updatedTet = controller.repo.db.get().tetSchedules.find((s) => s.id === createdTet.id);
    expect(updatedTet?.participants.some((p) => p.status === 'JOINED')).toBe(true);

    const beforeSupport = controller.repo.db.get().supportRequests.length;
    controller.createSupportRequestDirectly('Quyên góp quỹ khuyến học đầu năm', 'Trao học bổng cho các cháu đỗ đại học.', 'ALL_CLAN');
    expect(controller.repo.db.get().supportRequests).toHaveLength(beforeSupport + 1);

    // Bấm "Hỏi Trợ lý AI về người này" từ tab khác -> về CHAT và trả thẻ MEMBER_CARD
    controller.askAiFromOtherTab('Tìm Ngô Minh Khang');
    expect(controller.state.get().tab).toBe('CHAT');
    await waitProcessed(controller);
    const lastCard = expectPayload(lastMessage(controller), 'MEMBER_CARD').memberWithRelation;
    expect(lastCard.member.fullName).toBe('Ngô Minh Khang');
  });

  it('14_voiceWebSpeech_transcribesAndProcesses (mở rộng web — không có trong bản Android)', async () => {
    const { controller, recognizer, recorder } = makeParity();
    recognizer.transcript = 'Giỗ sắp tới';

    await expect(controller.beginVoiceRecording()).resolves.toBe(true);
    expect(recorder.isRecording.get()).toBe(true);
    await controller.finishVoiceRecording();
    await waitProcessed(controller);

    // Bong bóng tin nhắn thoại .m4a + localAgent thật xử lý phiên âm (không qua processVoiceAudio)
    expect(controller.state.get().messages.some((m) => m.sender === 'USER' && m.text.includes('.m4a'))).toBe(true);
    expect(lastMessage(controller).payload.uiType).toBe('MEMORIAL_CARD');
  });
});
