import { createContext, useContext, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import type { ClanDb } from '../domain/types';
import type { ChatUiState, Controller, StoredPrefs } from './contracts';

const AppContext = createContext<Controller | null>(null);

export function AppProvider({ controller, children }: { controller: Controller; children: ReactNode }) {
  return <AppContext.Provider value={controller}>{children}</AppContext.Provider>;
}

/** Controller của ứng dụng (state + actions). */
export function useApp(): Controller {
  const controller = useContext(AppContext);
  if (!controller) throw new Error('useApp phải được dùng bên trong <AppProvider>');
  return controller;
}

/** Trạng thái phiên (tab, tin nhắn, activeMember…). Component render lại khi state đổi. */
export function useAppState(): ChatUiState {
  const controller = useContext(AppContext);
  if (!controller) throw new Error('useAppState phải được dùng bên trong <AppProvider>');
  return useStore(controller.state, (s) => s);
}

/** Toàn bộ sổ gia phả (5 collection), render lại khi có ghi dữ liệu. */
export function useDb(): ClanDb {
  const controller = useContext(AppContext);
  if (!controller) throw new Error('useDb phải được dùng bên trong <AppProvider>');
  return useStore(controller.repo.db, (s) => s);
}

/** Tùy chọn đã lưu (TTS tự đọc, chữ lớn, theme, danh tính đang tra cứu). */
export function usePrefs(): StoredPrefs {
  const controller = useContext(AppContext);
  if (!controller) throw new Error('usePrefs phải được dùng bên trong <AppProvider>');
  return useStore(controller.prefs, (s) => s);
}
