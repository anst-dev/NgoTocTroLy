/**
 * Fake Controller + helper render dùng chung cho test src/ui/chat (thay ChatViewModel thật của W2a).
 * Chỉ dùng trong test — cast `as unknown as Controller` chấp nhận được ở đây.
 */
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import type { ReactNode } from 'react';
import { DEFAULT_PREFS, type ChatUiState, type ClanAuthState, type Controller } from '../../app/contracts';
import type { ChatMessage, ClanDb, Member, UpcomingMemorial } from '../../domain/types';
import type { Store } from '../../lib/store';
import { createStore } from '../../lib/store';
import { AppProvider } from '../../app/context';
import { installBrowserMocks } from '../../test/browser';

export const EMPTY_DB: ClanDb = { members: [], relationships: [], tetSchedules: [], supportRequests: [], knowledge: [] };

export const DEFAULT_AUTH: ClanAuthState = {
  isFirebaseConfigured: false,
  isSignedIn: false,
  uid: null,
  email: null,
  displayName: null,
  role: 'MEMBER',
  isBusy: false,
  errorMessage: null,
};

export const DEFAULT_CHAT_STATE: ChatUiState = {
  tab: 'CHAT',
  messages: [],
  inputText: '',
  isProcessing: false,
  isAdminOrElder: false,
  activeMember: null,
  upcomingMemorials: [],
  showProfileSheet: false,
  showAiNoticeBanner: true,
  isCloudGeminiConnected: false,
  auth: DEFAULT_AUTH,
  notice: null,
};

export interface FakeRecorderStores {
  isRecording: Store<boolean>;
  amplitude: Store<number>;
  elapsedMillis: Store<number>;
}

/** Store cho giá trị nguyên thủy (createStore chỉ nhận object — như platform/recorder.ts). */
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

export interface FakeApp {
  controller: Controller;
  state: Store<ChatUiState>;
  recorder: FakeRecorderStores;
}

/** Controller đủ mọi method của contracts.Controller đều là vi.fn(); state là store thật. */
export function makeFakeController(overrides?: Partial<ChatUiState>): FakeApp {
  const state: Store<ChatUiState> = createStore<ChatUiState>({ ...DEFAULT_CHAT_STATE, auth: { ...DEFAULT_AUTH } });
  const recorder = {
    isRecording: primitiveStore(false),
    amplitude: primitiveStore(0),
    elapsedMillis: primitiveStore(0),
  };
  const controller = {
    state,
    repo: { db: createStore<ClanDb>({ ...EMPTY_DB }) },
    recorder: {
      ...recorder,
      lastFailure: null,
      startRecording: vi.fn(async () => true),
      stopRecording: vi.fn(async () => null),
      cancelRecording: vi.fn(),
    },
    tts: {
      isSpeaking: primitiveStore(false),
      speakingMessageId: primitiveStore<string | null>(null),
      speak: vi.fn(),
      toggleSpeak: vi.fn(),
      stop: vi.fn(),
      shutdown: vi.fn(),
    },
    auth: { auth: createStore({ ...DEFAULT_AUTH }) },
    cloud: { isConfigured: false },
    agent: { isCloudGeminiConnected: false },
    prefs: createStore({ ...DEFAULT_PREFS }),

    // Mọi method Controller — mặc định no-op; vài cái gắn thẳng vào state như bản thật.
    onInputTextChanged: vi.fn((text: string) => state.set({ inputText: text })),
    sendCurrentInput: vi.fn(),
    sendTextQuery: vi.fn(),
    beginVoiceRecording: vi.fn(async () => true),
    finishVoiceRecording: vi.fn(async () => undefined),
    cancelVoiceRecording: vi.fn(),
    toggleTtsAutoRead: vi.fn(),
    toggleSpeakMessage: vi.fn(),
    onTetRsvpSelected: vi.fn(),
    onToggleSupportResolved: vi.fn(),
    onConfirmWriteAction: vi.fn(async () => undefined),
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
    signInWithGoogle: vi.fn(async () => undefined),
    signInWithEmail: vi.fn(async () => undefined),
    registerWithEmail: vi.fn(async () => undefined),
    signOutAccount: vi.fn(async () => undefined),
    syncSeedDataToCloud: vi.fn(async () => undefined),
  } as unknown as Controller;

  if (overrides) state.set(overrides);
  return { controller, state, recorder };
}

/** Render UI bên trong AppProvider với fake controller; trả kèm controller/store để assert. */
export function renderWithApp(ui: ReactNode, overrides?: Partial<ChatUiState>): ReturnType<typeof render> & FakeApp {
  installBrowserMocks();
  const { controller, state, recorder } = makeFakeController(overrides);
  const view = render(<AppProvider controller={controller}>{ui}</AppProvider>);
  return { ...view, controller, state, recorder };
}

// ── Factory dữ liệu dùng chung cho test ──

export function makeMember(partial?: Partial<Member>): Member {
  return {
    id: 'm1',
    fullName: 'Ngô Văn An',
    aliases: [],
    generation: 4,
    isDeceased: false,
    avatarUrl: '',
    phone: '',
    zaloLink: '',
    location: '',
    occupation: '',
    mentorTags: [],
    isMentorAvailable: false,
    memorialInfo: null,
    ...partial,
  };
}

export function makeMessage(partial?: Partial<ChatMessage>): ChatMessage {
  return {
    id: 'msg1',
    sender: 'ASSISTANT',
    text: '',
    speechText: '',
    payload: { uiType: 'TEXT' },
    toolUsed: null,
    isSampleAiOutput: false,
    timestampMillis: 1_700_000_000_000,
    ...partial,
  };
}

export function makeMemorial(partial?: Partial<UpcomingMemorial>): UpcomingMemorial {
  return {
    member: makeMember({ id: 'm_cuto', fullName: 'Ngô Văn Cẩn', isDeceased: true }),
    relationLabel: 'Cụ tổ',
    lunarDateText: '12 tháng 8 ÂL',
    solarDateText: '30/09/2026',
    daysRemaining: 45,
    ...partial,
  };
}
