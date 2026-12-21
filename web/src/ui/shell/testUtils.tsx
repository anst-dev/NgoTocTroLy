/**
 * Fake Controller + render helper dùng chung cho test src/ui/shell và src/ui/clan:
 * state ChatUiState đầy đủ, db = store seed gốc; vài method gắn thẳng store
 * (toggle TTS/chữ lớn/Admin, chọn tab, mở/đóng sheet) để test đọc được hiệu ứng thật.
 */
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { AppProvider } from '../../app/context';
import { DEFAULT_PREFS } from '../../app/contracts';
import type { AppTab, ChatUiState, ClanAuthState, Controller } from '../../app/contracts';
import {
  initialMembers,
  initialNgoTocKnowledge,
  initialRelationships,
  initialSupportRequests,
  initialTetSchedules,
} from '../../domain/seed';
import type { ClanDb } from '../../domain/types';
import { createStore } from '../../lib/store';
import type { Store } from '../../lib/store';
import { installBrowserMocks } from '../../test/browser';

/** Store cho giá trị nguyên thủy (Store<T> của store.ts chỉ nhận object nên phải bọc + cast). */
const primStore = <T,>(value: T): Store<T> => createStore({ value }) as unknown as Store<T>;

const AUTH_STATE: ClanAuthState = {
  isFirebaseConfigured: false,
  isSignedIn: false,
  uid: null,
  email: null,
  displayName: null,
  role: 'MEMBER',
  isBusy: false,
  errorMessage: null,
};

export function makeFakeController(stateOverrides: Partial<ChatUiState> = {}): Controller {
  const db = createStore<ClanDb>({
    members: initialMembers(),
    relationships: initialRelationships(),
    tetSchedules: initialTetSchedules(),
    supportRequests: initialSupportRequests(),
    knowledge: initialNgoTocKnowledge(),
  });
  const state = createStore<ChatUiState>({
    tab: 'CHAT',
    messages: [],
    inputText: '',
    isProcessing: false,
    isAdminOrElder: false,
    // Người tra cứu mặc định: Anh Minh (Đời 4) — đúng kịch bản chính của ứng dụng
    activeMember: db.get().members.find((m) => m.id === 'm_anh_minh') ?? null,
    upcomingMemorials: [],
    showProfileSheet: false,
    showAiNoticeBanner: false,
    isCloudGeminiConnected: false,
    auth: AUTH_STATE,
    notice: null,
    ...stateOverrides,
  });
  const prefs = createStore({ ...DEFAULT_PREFS });
  return {
    state,
    repo: {
      db,
      getUpcomingMemorials: vi.fn(() => []),
      findMemberAndRelation: vi.fn(() => []),
      getTetSchedules: vi.fn(() => db.get().tetSchedules),
      createTetSchedule: vi.fn(),
      updateTetRsvp: vi.fn(),
      searchMentors: vi.fn(() => []),
      getSupportRequests: vi.fn(() => db.get().supportRequests),
      createSupportRequest: vi.fn(),
      toggleSupportRequestResolved: vi.fn(),
      upsertMember: vi.fn(),
      upsertRelationship: vi.fn(),
      searchNgoTocHistory: vi.fn(() => db.get().knowledge),
    },
    recorder: {
      isRecording: primStore(false),
      amplitude: primStore(0),
      elapsedMillis: primStore(0),
      lastFailure: null,
      startRecording: vi.fn(async () => false),
      stopRecording: vi.fn(async () => null),
      cancelRecording: vi.fn(),
    },
    tts: {
      isSpeaking: primStore(false),
      speakingMessageId: primStore<string | null>(null),
      speak: vi.fn(),
      toggleSpeak: vi.fn(),
      stop: vi.fn(),
      shutdown: vi.fn(),
    },
    auth: {
      auth: createStore<ClanAuthState>({ ...AUTH_STATE }),
      signInWithGoogle: vi.fn(),
      signInWithEmailPassword: vi.fn(),
      registerWithEmailPassword: vi.fn(),
      signOut: vi.fn(async () => undefined),
      clearError: vi.fn(),
    },
    cloud: {
      isConfigured: false,
      start: vi.fn(),
      stop: vi.fn(),
      onLocalWrite: vi.fn(),
      seedCloudIfEmpty: vi.fn(),
    },
    agent: {
      isCloudGeminiConnected: false,
      processTextQuery: vi.fn(),
      processVoiceAudio: vi.fn(),
    },
    prefs,
    onInputTextChanged: vi.fn((text: string) => state.set({ inputText: text })),
    sendCurrentInput: vi.fn(),
    sendTextQuery: vi.fn(),
    beginVoiceRecording: vi.fn(async () => false),
    finishVoiceRecording: vi.fn(async () => undefined),
    cancelVoiceRecording: vi.fn(),
    toggleTtsAutoRead: vi.fn(() => prefs.set({ ttsAutoRead: !prefs.get().ttsAutoRead })),
    toggleSpeakMessage: vi.fn(),
    onTetRsvpSelected: vi.fn(),
    onToggleSupportResolved: vi.fn(),
    onConfirmWriteAction: vi.fn(async () => undefined),
    onCancelWriteAction: vi.fn(),
    selectTab: vi.fn((tab: AppTab) => state.set({ tab })),
    askAiFromOtherTab: vi.fn(),
    selectActiveMember: vi.fn(),
    updateTetRsvpDirect: vi.fn(),
    toggleSupportResolvedDirect: vi.fn(),
    addMemberDirectly: vi.fn(),
    updateMemberDirectly: vi.fn(),
    createTetScheduleDirectly: vi.fn(),
    createSupportRequestDirectly: vi.fn(),
    toggleLargeTextMode: vi.fn(() => prefs.set({ largeTextMode: !prefs.get().largeTextMode })),
    toggleAdminOrElder: vi.fn(() => state.set((s) => ({ isAdminOrElder: !s.isAdminOrElder }))),
    setTheme: vi.fn(),
    setProfileSheetVisible: vi.fn((visible: boolean) => state.set({ showProfileSheet: visible })),
    dismissAiNoticeBanner: vi.fn(),
    notify: vi.fn(),
    clearNotice: vi.fn(),
    signInWithGoogle: vi.fn(async () => undefined),
    signInWithEmail: vi.fn(async () => undefined),
    registerWithEmail: vi.fn(async () => undefined),
    signOutAccount: vi.fn(async () => undefined),
    syncSeedDataToCloud: vi.fn(async () => undefined),
  } satisfies Controller;
}

/** Render UI bên trong AppProvider với fake controller; trả kèm controller để assert. */
export function renderShell(
  ui: ReactNode,
  stateOverrides: Partial<ChatUiState> = {},
): ReturnType<typeof render> & { controller: Controller } {
  installBrowserMocks();
  const controller = makeFakeController(stateOverrides);
  const view = render(<AppProvider controller={controller}>{ui}</AppProvider>);
  return { controller, ...view };
}
