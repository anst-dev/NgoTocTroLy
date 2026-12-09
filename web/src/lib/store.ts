import { useSyncExternalStore } from 'react';

/**
 * Store tối giản thay cho StateFlow của Android: một đối tượng state bất biến,
 * notify cho mọi subscriber khi có trường thay đổi (so sánh Object.is).
 */
export interface Store<T> {
  get: () => T;
  set: (patch: Partial<T> | ((s: T) => Partial<T>)) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (patch) => {
      const next = typeof patch === 'function' ? patch(state) : patch;
      // State dạng mảng (VD: hàng chờ đóng góp) → thay nguyên khối, không spread
      if (Array.isArray(state) && Array.isArray(next)) {
        if (state.length === next.length && state.every((v, i) => Object.is(v, next[i]))) return;
        state = next as T;
        listeners.forEach((fn) => fn());
        return;
      }
      let changed = false;
      for (const key in next) {
        if (!Object.is(next[key], state[key])) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
      state = { ...state, ...next } as T;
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

/** Hook đọc có chọn (selector) từ Store — component chỉ render lại theo giá trị selector trả về. */
export function useStore<T, S>(store: Store<S>, selector: (s: S) => T): T {
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  return selector(state);
}
