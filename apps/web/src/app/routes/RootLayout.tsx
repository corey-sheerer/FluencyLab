import { Outlet, useRouterState } from "@tanstack/react-router";
import { type ReactElement, useEffect } from "react";
import { toast } from "sonner";

import { extractModuleIdFromPath, headerFor, shellView } from "@/app/routeHelpers";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/domains/auth/authContext";
import { AccountMenu } from "@/domains/auth/components/AccountMenu";
import { useModule } from "@/domains/catalog/useModule";
import { useGlobalModules } from "@/domains/catalog/useModules";

export function RootLayout(): ReactElement {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { status, sessionExpired, clearSessionExpired } = useAuth();
  const modules = useGlobalModules();
  const isManageModulePath = pathname.startsWith("/create/modules/");
  const activeModuleId =
    isManageModulePath && status !== "authenticated" ? "" : extractModuleIdFromPath(pathname);
  const activeModule = useModule(activeModuleId, {
    enabled: isManageModulePath ? status === "authenticated" : status !== "initializing",
    isAuthenticated: status === "authenticated",
  });
  const view = shellView(pathname);
  const headerTitle = headerFor(pathname, modules.data, activeModule.data ?? null);

  useEffect(() => {
    if (!sessionExpired) {
      return;
    }
    toast("Your session expired. Sign in again to continue.");
    clearSessionExpired();
  }, [sessionExpired, clearSessionExpired]);

  return (
    <AppShell view={view} headerTitle={headerTitle} accountSlot={<AccountMenu />}>
      <Outlet />
    </AppShell>
  );
}
