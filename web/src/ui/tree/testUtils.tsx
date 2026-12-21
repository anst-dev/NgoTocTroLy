/**
 * Fake Controller + render helper cho test tab Sơ đồ cây:
 * state ChatUiState đầy đủ, db = store seed gốc, mọi method điều khiển là vi.fn().
 */
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { AppProvider } from '../../app/context';
import type { ChatUiState, ClanAuthState, Controller } from '../../app/contracts';
import { DEFAULT_PREFS } from '../../app/contracts';
import { initialMembers, initialNgoTocKnowledge, initialRelationships, initialSupportRequests, initialTetSchedules } from '../../domain/seed';
import type { ClanDb } from '../../domain/types';
import { createStore } from '../../lib/store';
import type { Store } from '../../lib/store';
import { installBrowserMocks } from '../../test/browser';
import { TreeScreen } from './TreeScreen';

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
    tab: 'TREE',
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
      auth: createStore<ClanAuthState>(AUTH_STATE),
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
    prefs: createStore({ ...DEFAULT_PREFS }),
    onInputTextChanged: vi.fn(),
    sendCurrentInput: vi.fn(),
    sendTextQuery: vi.fn(),
    beginVoiceRecording: vi.fn(),
    finishVoiceRecording: vi.fn(),
    cancelVoiceRecording: vi.fn(),
    toggleTtsAutoRead: vi.fn(),
    toggleSpeakMessage: vi.fn(),
    onTetRsvpSelected: vi.fn(),
    onToggleSupportResolved: vi.fn(),
    onConfirmWriteAction: vi.fn(),
    onCancelWriteAction: vi.fn(),
    selectTab: vi.fn(),
    askAiFromOtherTab: vi.fn(),
    selectActiveMember: vi.fn(),
    updateTetRsvpDirect: vi.fn(),
    toggleSupportResolvedDirect: vi.fn(),
    addMemberDirectly: vi.fn(),
    updateMemberDirectly: vi.fn(),
    createTetScheduleDirectly: vi.fn(),
    createSupportRequestDirectly: vi.fn(),
    toggleLargeTextMode: vi.fn(),
    toggleAdminOrElder: vi.fn(),
    setTheme: vi.fn(),
    setProfileSheetVisible: vi.fn(),
    dismissAiNoticeBanner: vi.fn(),
    notify: vi.fn(),
    clearNotice: vi.fn(),
    signInWithGoogle: vi.fn(),
    signInWithEmail: vi.fn(),
    registerWithEmail: vi.fn(),
    signOutAccount: vi.fn(),
    syncSeedDataToCloud: vi.fn(),
  } satisfies Controller;
}

/** Render TreeScreen (hoặc UI tuỳ ý) bên trong AppProvider với fake controller. */
export function renderTree(
  ui: ReactNode = <TreeScreen />,
  stateOverrides: Partial<ChatUiState> = {},
): ReturnType<typeof render> & { controller: Controller } {
  installBrowserMocks();
  const controller = makeFakeController(stateOverrides);
  const view = render(<AppProvider controller={controller}>{ui}</AppProvider>);
  return { controller, ...view };
}
