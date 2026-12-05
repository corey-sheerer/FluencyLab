export interface Timer {
  set(callback: () => void, delayMs: number): number;
  clear(id: number): void;
}

export const browserTimer: Timer = {
  set(callback, delayMs) {
    return window.setTimeout(callback, delayMs);
  },
  clear(id) {
    window.clearTimeout(id);
  },
};
