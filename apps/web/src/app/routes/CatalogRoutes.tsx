import { getRouteApi, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import type { ReactElement } from "react";

import { ModuleRouteView } from "@/app/ModuleRouteView";
import { QueryLoadState } from "@/components/feedback/QueryLoadState";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/domains/auth/authContext";
import { buildLoginRedirectTarget } from "@/domains/auth/redirectPath";
import { CatalogPage } from "@/domains/catalog/components/CatalogPage";
import { MyLibraryTab } from "@/domains/catalog/components/MyLibraryTab";
import { useModule } from "@/domains/catalog/useModule";
import { ApiRequestError } from "@/lib/http/errors";

const catalogRouteApi = getRouteApi("/catalog");
const moduleRouteApi = getRouteApi("/modules/$moduleId");

export function CatalogRoute(): ReactElement {
  const { status } = useAuth();
  const { tab } = catalogRouteApi.useSearch();
  const navigate = useNavigate();
  const isAuthenticated = status === "authenticated";
  const activeTab: "catalog" | "library" =
    isAuthenticated && tab === "library" ? "library" : "catalog";

  return (
    <CatalogPage
      showTabs={isAuthenticated}
      activeTab={activeTab}
      onTabChange={(nextTab) => {
        if (nextTab === "library") {
          void navigate({ to: "/catalog", search: { tab: "library" } });
          return;
        }
        void navigate({ to: "/catalog", search: {} });
      }}
      myLibrarySlot={
        isAuthenticated && activeTab === "library" ? <MyLibraryTab /> : undefined
      }
    />
  );
}

export function ModuleRoute(): ReactElement {
  const { moduleId } = moduleRouteApi.useParams();
  const location = useRouterState({ select: (state) => state.location });
  const { status } = useAuth();
  const moduleQuery = useModule(moduleId, {
    enabled: status !== "initializing",
    isAuthenticated: status === "authenticated",
  });

  if (status === "initializing" || (moduleQuery.isPending && !moduleQuery.data)) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <QueryLoadState
          loadingLabel="Loading modules"
          errorFallback="Modules could not be loaded."
          query={
            status === "initializing"
              ? {
                  isPending: true,
                  isError: false,
                  error: null,
                  refetch: moduleQuery.refetch,
                }
              : moduleQuery
          }
        />
      </div>
    );
  }

  if (moduleQuery.isError) {
    const isNotFound =
      moduleQuery.error instanceof ApiRequestError && moduleQuery.error.status === 404;

    if (isNotFound) {
      return (
        <ModuleNotFoundFallback
          showSignIn={status === "unauthenticated"}
          redirectTarget={buildLoginRedirectTarget(location.pathname, location.searchStr)}
        />
      );
    }

    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <QueryLoadState
          query={moduleQuery}
          loadingLabel="Loading modules"
          errorFallback="Modules could not be loaded."
        />
      </div>
    );
  }

  const module = moduleQuery.data;
  if (!module) {
    return <ModuleNotFoundFallback showSignIn={false} redirectTarget="/" />;
  }

  return (
    <ModuleRouteView
      key={module.id}
      module={module}
      isAuthenticated={status === "authenticated"}
    />
  );
}

interface ModuleNotFoundFallbackProps {
  showSignIn: boolean;
  redirectTarget: string;
}

function ModuleNotFoundFallback({
  showSignIn,
  redirectTarget,
}: ModuleNotFoundFallbackProps): ReactElement {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
      <Card className="w-full max-w-lg bg-card">
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-foreground">
            {showSignIn
              ? "This module isn't available. If it's a personal module, sign in to view it."
              : "This module isn't available."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {showSignIn ? (
              <Button asChild className="min-h-11 min-w-11 px-4">
                <Link
                  to="/login"
                  search={redirectTarget !== "/" ? { redirect: redirectTarget } : {}}
                >
                  Sign in
                </Link>
              </Button>
            ) : null}
            <Button
              asChild
              variant={showSignIn ? "ghost" : "outline"}
              className="min-h-11 min-w-11 px-4"
            >
              <Link to="/catalog">Back to catalog</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
