import { create } from "zustand";

export type ColorScheme = "light" | "dark";

interface ThemeState {
  theme: ColorScheme;
  setTheme: (theme: ColorScheme) => void;
  toggleTheme: () => void;
}

interface ThemeActions {
  setTheme: (theme: ColorScheme) => void;
  toggleTheme: () => void;
}

export const useThemeStore = create<ThemeState & ThemeActions>((set) => ({
  theme: "light",
  setTheme: (theme) => set({ theme }),
  toggleTheme: () =>
    set((state) => ({
      theme: state.theme === "dark" ? "light" : "dark",
    })),
}));
