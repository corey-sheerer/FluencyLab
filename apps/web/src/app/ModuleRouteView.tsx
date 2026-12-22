import { useNavigate } from "@tanstack/react-router";

import { ModulePage } from "@/domains/catalog/components/ModulePage";
import type { CatalogModule } from "@/domains/catalog/schemas";

export interface ModuleRouteViewProps {
  module: CatalogModule;
  isAuthenticated: boolean;
}

/**
 * Orchestrates `/modules/$moduleId` as a strictly read-only study view.
 */
export function ModuleRouteView({ module, isAuthenticated }: ModuleRouteViewProps) {
  const navigate = useNavigate();
  const isPersonal = isAuthenticated && module.visibility === "personal";

  return (
    <ModulePage
      module={module}
      isAuthenticated={isAuthenticated}
      isPersonal={isPersonal}
      onBack={() => {
        if (isPersonal) {
          void navigate({ to: "/catalog", search: { tab: "library" } });
          return;
        }
        void navigate({ to: "/catalog" });
      }}
      onOpenLaunch={(resourceId, launchId) => {
        void navigate({
          to: "/resources/$resourceId/$toolId",
          params: { resourceId, toolId: launchId },
          search: { module: module.id },
        });
      }}
      onRequireSignIn={(resourceId, launchId) => {
        void navigate({
          to: "/login",
          search: {
            redirect: `/resources/${encodeURIComponent(resourceId)}/${encodeURIComponent(launchId)}?module=${encodeURIComponent(module.id)}`,
          },
        });
      }}
    />
  );
}
