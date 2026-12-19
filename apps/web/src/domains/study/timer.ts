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

export interface Clock {
  now(): number;
}

export const browserClock: Clock = {
  now() {
    return Date.now();
  },
};

export interface VisibilityObserver {
  isHidden(): boolean;
  subscribe(onChange: (hidden: boolean) => void): () => void;
}

export const browserVisibility: VisibilityObserver = {
  isHidden() {
    return typeof document !== "undefined" && document.hidden;
  },
  subscribe(onChange) {
    if (typeof document === "undefined") {
      return () => undefined;
    }
    const handle = () => {
      onChange(document.hidden);
    };
    document.addEventListener("visibilitychange", handle);
    return () => {
      document.removeEventListener("visibilitychange", handle);
    };
  },
};
