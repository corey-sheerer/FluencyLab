import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Toaster } from "sonner";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import type { PermissiveIconName } from "@/components/ui/icon-allowlist";
import { useThemeStore } from "@/stores/useThemeStore";
import { cn } from "@/lib/utils";

export type AppView = "home" | "catalog" | "create" | "services";

interface AppShellProps {
  view: AppView;
  headerTitle?: string | null;
  accountSlot?: ReactNode;
  children: ReactNode;
}

const NAV_ITEMS: readonly {
  id: AppView;
  to: "/" | "/catalog" | "/create" | "/services";
  label: string;
  icon: PermissiveIconName;
}[] = [
  { id: "home", to: "/", label: "Home", icon: "lucide:house" },
  { id: "catalog", to: "/catalog", label: "Catalog", icon: "lucide:layout-grid" },
  { id: "create", to: "/create", label: "Create", icon: "lucide:square-plus" },
  { id: "services", to: "/services", label: "Services", icon: "lucide:sparkles" },
];

const HEADER_TITLE: Record<AppView, string> = {
  home: "FluencyLab",
  catalog: "Learning Catalog",
  create: "Create",
  services: "Services",
};

export function AppShell({ view, headerTitle, accountSlot, children }: AppShellProps) {
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const nextTheme = theme === "dark" ? "light" : "dark";

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      <aside className="sticky top-0 flex h-dvh w-[4.5rem] shrink-0 flex-col items-center border-r border-border px-1 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)]">
        <nav aria-label="Primary" className="flex flex-1 flex-col items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const selected = item.id === view;
            return (
              <Button
                key={item.id}
                asChild
                variant="ghost"
                className={cn(
                  "h-auto min-h-11 w-14 min-w-11 flex-col gap-1 px-0.5",
                  selected && "bg-accent text-accent-foreground",
                )}
              >
                <Link to={item.to} aria-label={item.label} aria-current={selected ? "page" : undefined}>
                  <AppIcon icon={item.icon} />
                  <span className="text-[10px] leading-none font-medium whitespace-nowrap">{item.label}</span>
                </Link>
              </Button>
            );
          })}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <h1 className="min-w-0 truncate font-display text-2xl leading-none text-foreground sm:text-3xl">
            {headerTitle ?? HEADER_TITLE[view]}
          </h1>
          <div className="flex items-center gap-1">
            {accountSlot}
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
        <main className="min-w-0 flex-1 pb-[env(safe-area-inset-bottom)]">{children}</main>
      </div>
      <Toaster theme={theme} />
    </div>
  );
}
