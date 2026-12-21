/**
 * Hợp đồng giao tiếp giữa các tầng của Web App (thay cho các interface/ViewModel của Android).
 * Mọi tầng (data, agent, platform, UI) chỉ phụ thuộc vào file này — không phụ thuộc lẫn nhau.
 */
import type { Store } from '../lib/store';
import type { Result } from '../lib/utils';
import type {
  ChatMessage,
  ClanDb,
  Collection,
  KnowledgeCategory,
  Member,
  MemberWithRelation,
  NgoTocKnowledge,
  Relationship,
  RelationType,
  RsvpStatus,
  SupportRequest,
  SupportVisibility,
  TetSchedule,
  UpcomingMemorial,
} from '../domain/types';

// ───────────────────────── App state ─────────────────────────

export type AppTab = 'CHAT' | 'TREE' | 'DIRECTORY' | 'CONTRIBUTE';
export type ThemeMode = 'system' | 'light' | 'dark';
export type ClanUserRole = 'MEMBER' | 'ADMIN_ELDER';

export interface ClanAuthState {
  isFirebaseConfigured: boolean;
  isSignedIn: boolean;
  uid: string | null;
  email: string | null;
  displayName: string | null;
  role: ClanUserRole;
  isBusy: boolean;
  errorMessage: string | null;
}

/** Port của ChatUiState (ChatViewModel.kt). `notice` = bannerErrorMessage của Android (hiện bằng Snackbar). */
export interface ChatUiState {
  tab: AppTab;
  messages: ChatMessage[];
  inputText: string;
  isProcessing: boolean;
  isAdminOrElder: boolean;
  activeMember: Member | null;
  upcomingMemorials: UpcomingMemorial[];
  showProfileSheet: boolean;
  showAiNoticeBanner: boolean;
  isCloudGeminiConnected: boolean;
  auth: ClanAuthState;
  notice: string | null;
}

export interface StoredPrefs {
  ttsAutoRead: boolean;
  largeTextMode: boolean;
  activeMemberId: string | null;
  theme: ThemeMode;
}

export const DEFAULT_PREFS: StoredPrefs = { ttsAutoRead: false, largeTextMode: false, activeMemberId: null, theme: 'system' };

/** Các khóa localStorage — index.html đọc khóa prefs inline để áp theme ngay khi mở ứng dụng. */
export const STORAGE_KEYS = {
  db: 'ngotoc.db.v1',
  prefs: 'ngotoc.prefs.v1',
  chat: 'ngotoc.chat.v1',
  quota: 'ngotoc_ai_quota_guard',
} as const;

// ───────────────────────── Data ─────────────────────────

/**
 * Port của ClanRepository + LocalRoomClanRepository (ClanRepository.kt).
 * Thao tác đồng bộ trên store `db` (đã sort ổn định: members theo (generation, fullName),
 * tetSchedules theo startTimeIso, supportRequests theo createdAtMillis giảm dần).
 */
export interface ClanRepository {
  readonly db: Store<ClanDb>;
  /** Tuỳ chọn: ghi JSON hiện tại của db xuống localStorage (dùng khi merge dữ liệu Cloud về). */
  readonly persist?: () => void;
  getUpcomingMemorials(daysAhead: number, requesterId: string | null): UpcomingMemorial[];
  findMemberAndRelation(queryName: string, requesterId: string | null): MemberWithRelation[];
  getTetSchedules(): TetSchedule[];
  createTetSchedule(title: string, startTimeIso: string, stops: string[], leaderName: string): TetSchedule;
  updateTetRsvp(scheduleId: string, memberId: string, memberName: string, status: RsvpStatus): TetSchedule | null;
  searchMentors(topicOrSkill: string): Member[];
  getSupportRequests(isAdminOrElder: boolean): SupportRequest[];
  createSupportRequest(
    title: string,
    description: string,
    visibility: SupportVisibility,
    createdBy: string,
    createdByName: string,
  ): SupportRequest;
  toggleSupportRequestResolved(requestId: string): SupportRequest | null;
  upsertMember(member: Member): Member;
  upsertRelationship(relationship: Relationship): Relationship;
  searchNgoTocHistory(query: string, category?: KnowledgeCategory | null): NgoTocKnowledge[];
}

/**
 * Port của FirestoreSyncedClanRepository: đồng bộ 2 chiều với Cloud Firestore
 * (chỉ bật khi có cấu hình Firebase VÀ người dùng đã đăng nhập).
 */
export interface CloudSync {
  readonly isConfigured: boolean;
  start(isAdminElder: boolean): void;
  stop(): void;
  /** Gọi ngay sau mỗi thao tác ghi cục bộ thành công (pushDocSafely); 'contributions' = hàng chờ đóng góp (W9). */
  onLocalWrite(collection: Collection | 'contributions', id: string): void;
  seedCloudIfEmpty(isAdminElder: boolean): Promise<Result<number>>;
}

/** Giao diện Firestore tối giản để logic đồng bộ có thể unit-test bằng fake. */
export type DocData = Record<string, unknown>;
export interface DocSnapshotLike {
  id: string;
  data(): DocData | undefined;
}
export interface QueryLike {
  where(field: string, op: '==', value: unknown): QueryLike;
  limit(count: number): QueryLike;
  get(): Promise<DocSnapshotLike[]>;
  onSnapshot(cb: (docs: DocSnapshotLike[] | null, error: unknown) => void): () => void;
}
export interface WriteBatchLike {
  set(collection: string, id: string, data: DocData, opts?: { merge?: boolean }): void;
  commit(): Promise<void>;
}
export interface FirestoreLike {
  collection(name: string): QueryLike;
  /** Đọc 1 doc theo id (users/{uid}); null = không tồn tại (khớp snap.exists() của Kotlin). */
  getDoc(collection: string, id: string): Promise<DocSnapshotLike | null>;
  setDoc(collection: string, id: string, data: DocData, opts?: { merge?: boolean }): Promise<void>;
  updateDoc(collection: string, id: string, fields: DocData): Promise<void>;
  writeBatch(): WriteBatchLike;
}

export interface ClanAuthRepository {
  readonly auth: Store<ClanAuthState>;
  signInWithGoogle(): Promise<Result<ClanAuthState>>;
  signInWithEmailPassword(email: string, password: string): Promise<Result<ClanAuthState>>;
  registerWithEmailPassword(email: string, password: string, displayName: string): Promise<Result<ClanAuthState>>;
  signOut(): Promise<void>;
  clearError(): void;
}

// ───────────────────────── AI Agent ─────────────────────────

export interface AgentContext {
  activeMember: Member | null;
  isAdminOrElder: boolean;
}

/** Tệp ghi âm vừa thu (Android dùng File .m4a; Web dùng Blob của MediaRecorder). */
export interface RecordedAudio {
  blob: Blob;
  durationMillis: number;
  mimeType: string;
  sizeBytes: number;
}

export type UsageCheckResult = { allowed: true } | { allowed: false; reasonVi: string };

/** Port của AiUsageLimiter (AiUsageGuard.kt). */
export interface AiUsageLimiter {
  checkAndConsumeText(textLength: number): UsageCheckResult;
  checkAndConsumeAudio(durationMillis: number, fileBytes: number): UsageCheckResult;
  remainingDailyQuota(): number;
}

/** Port của AiRepository (AiRepository.kt). */
export interface AiRepository {
  readonly isCloudGeminiConnected: boolean;
  processTextQuery(userText: string, ctx: AgentContext): Promise<ChatMessage>;
  processVoiceAudio(audio: RecordedAudio, ctx: AgentContext): Promise<ChatMessage>;
}

// ───────────────────────── Platform ─────────────────────────

export type RecordFailure = 'denied' | 'failed' | null;

/** Port của VoiceRecorder / VoiceRecorderManager.kt (Push-to-Talk). */
export interface VoiceRecorder {
  readonly isRecording: Store<boolean>;
  /** 0..1, chuẩn hóa về [0.12, 1] khi đang ghi để sóng âm luôn mượt. */
  readonly amplitude: Store<number>;
  readonly elapsedMillis: Store<number>;
  readonly lastFailure: RecordFailure;
  /** Trả false (kèm lastFailure) khi không có micro / người dùng từ chối quyền. */
  startRecording(): Promise<boolean>;
  /** Trả null khi đang không ghi hoặc tap quá ngắn (không có dữ liệu). */
  stopRecording(): Promise<RecordedAudio | null>;
  cancelRecording(): void;
}

/** Port của SpeechSynthesizer / VietnameseTtsManager.kt (Web Speech Synthesis, giọng vi-VN). */
export interface SpeechSynthesizer {
  readonly isSpeaking: Store<boolean>;
  readonly speakingMessageId: Store<string | null>;
  speak(text: string, messageId: string): void;
  toggleSpeak(text: string, messageId: string): void;
  stop(): void;
  shutdown(): void;
}

/** Web Speech Recognition (không có ở bản Android) — nhận diện giọng nói miễn phí khi chưa nối Gemini. */
export interface SpeechRecognizer {
  readonly isAvailable: boolean;
  begin(): void;
  /** Câu phiên âm cuối cùng ('' nếu không nghe được / lỗi). */
  finish(): Promise<string>;
  cancel(): void;
}

// ───────────────────────── Controller (ChatViewModel) ─────────────────────────

export interface AddMemberInput {
  fullName: string;
  aliasesText: string;
  generation: number;
  phone: string;
  location: string;
  occupation: string;
  isDeceased: boolean;
  lunarDay: number | null;
  lunarMonth: number | null;
  relatedMemberId: string | null;
  relationType: RelationType | null;
}

export interface Controller {
  readonly state: Store<ChatUiState>;
  readonly repo: ClanRepository;
  readonly recorder: VoiceRecorder;
  readonly tts: SpeechSynthesizer;
  readonly auth: ClanAuthRepository;
  readonly cloud: CloudSync;
  readonly agent: AiRepository;
  readonly prefs: Store<StoredPrefs>;

  // Ô nhập & luồng hội thoại
  onInputTextChanged(text: string): void;
  sendCurrentInput(): void;
  sendTextQuery(query: string): void;
  /** Giữ nút Mic. Trả false kèm notice khi không khởi động được micro. */
  beginVoiceRecording(): Promise<boolean>;
  /** Thả nút Mic → gửi tệp ghi âm (hoặc phiên âm) tới trợ lý. */
  finishVoiceRecording(): Promise<void>;
  cancelVoiceRecording(): void;
  toggleTtsAutoRead(): void;
  toggleSpeakMessage(messageId: string, textToRead: string): void;
  onTetRsvpSelected(messageId: string, scheduleId: string, status: RsvpStatus): void;
  onToggleSupportResolved(messageId: string, requestId: string): void;
  onConfirmWriteAction(messageId: string): Promise<void>;
  onCancelWriteAction(messageId: string): void;

  // Điều hướng & thao tác trực tiếp từ tab Sơ đồ cây / Chi họ
  selectTab(tab: AppTab): void;
  askAiFromOtherTab(query: string): void;
  selectActiveMember(member: Member): void;
  updateTetRsvpDirect(scheduleId: string, status: RsvpStatus): void;
  toggleSupportResolvedDirect(requestId: string): void;
  addMemberDirectly(input: AddMemberInput): void;
  /** Sửa hồ sơ thành viên có sẵn (giữ id, avatar, thẻ mentor, tiểu sử/tọa độ mộ đã có). */
  updateMemberDirectly(memberId: string, input: AddMemberInput): void;
  createTetScheduleDirectly(title: string, startTimeIso: string, stopsText: string, leaderName: string): void;
  createSupportRequestDirectly(title: string, description: string, visibility: SupportVisibility): void;

  // Tùy chọn, hồ sơ & thông báo
  toggleLargeTextMode(): void;
  toggleAdminOrElder(): void;
  setTheme(theme: ThemeMode): void;
  setProfileSheetVisible(visible: boolean): void;
  dismissAiNoticeBanner(): void;
  /** Hiện một thông báo ngắn (Snackbar) — thay cho bannerErrorMessage của Android. */
  notify(message: string): void;
  clearNotice(): void;

  // Tài khoản Cloud & đồng bộ
  signInWithGoogle(): Promise<void>;
  signInWithEmail(email: string, password: string): Promise<void>;
  registerWithEmail(email: string, password: string, displayName: string): Promise<void>;
  signOutAccount(): Promise<void>;
  syncSeedDataToCloud(): Promise<void>;
}
