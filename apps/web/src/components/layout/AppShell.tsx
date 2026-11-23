import type { ReactNode } from "react";
import { Toaster } from "sonner";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { useThemeStore } from "@/stores/useThemeStore";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const nextTheme = theme === "dark" ? "light" : "dark";

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 px-4 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between">
          <p className="font-display text-lg text-foreground">FluencyLab</p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="min-h-11 min-w-11"
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => {
              document.documentElement.classList.toggle("dark", nextTheme === "dark");
              setTheme(nextTheme);
            }}
          >
            <AppIcon icon={theme === "dark" ? "lucide:sun" : "lucide:moon"} />
          </Button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl pb-[env(safe-area-inset-bottom)]">{children}</main>
      <Toaster theme={theme} />
    </div>
  );
}
