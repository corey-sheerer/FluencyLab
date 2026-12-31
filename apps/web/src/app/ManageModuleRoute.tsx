import { Link } from "@tanstack/react-router";

import { ManageModuleRouteView } from "@/app/ManageModuleRouteView";
import { QueryLoadState } from "@/components/feedback/QueryLoadState";
import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/domains/auth/authContext";
import { useModule } from "@/domains/catalog/useModule";
import { ApiRequestError } from "@/lib/http/errors";

export interface ManageModuleScreenProps {
  moduleId: string;
}

/**
 * Auth- and ownership-gated route controller for `/create/modules/$moduleId`.
 */
export function ManageModuleScreen({ moduleId }: ManageModuleScreenProps) {
  const { status } = useAuth();
  const isAuthenticated = status === "authenticated";
  const moduleQuery = useModule(isAuthenticated ? moduleId : "", {
    enabled: isAuthenticated,
    isAuthenticated,
  });

  if (status === "initializing") {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <QueryLoadState
          columns={1}
          loadingLabel="Loading modules"
          errorFallback="Modules could not be loaded."
          query={{
            isPending: true,
            isError: false,
            error: null,
            refetch: moduleQuery.refetch,
          }}
        />
      </div>
    );
  }

  if (status === "unauthenticated") {
    const redirectTarget = `/create/modules/${encodeURIComponent(moduleId)}`;
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <Button asChild variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2">
          <Link to="/create">
            <AppIcon icon="lucide:arrow-left" size={18} className="shrink-0" />
            Back to Create
          </Link>
        </Button>

        <Card className="w-full max-w-lg bg-card">
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
                <AppIcon icon="lucide:lock" size={20} />
              </span>
              <CardTitle>
                <h2 className="font-display text-lg leading-snug font-medium text-foreground">
                  Sign in to manage this module
                </h2>
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Personal modules are saved privately to your account. Sign in to edit details or
              organize resources.
            </p>
            <div>
              <Button asChild className="min-h-11 min-w-11 w-full px-5 sm:w-fit">
                <Link to="/login" search={{ redirect: redirectTarget }}>
                  Sign in
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (moduleQuery.isPending && !moduleQuery.data) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <QueryLoadState
          columns={1}
          query={moduleQuery}
          loadingLabel="Loading modules"
          errorFallback="Modules could not be loaded."
        />
      </div>
    );
  }

  if (moduleQuery.isError) {
    const isNotFound =
      moduleQuery.error instanceof ApiRequestError && moduleQuery.error.status === 404;

    if (isNotFound) {
      return <ManageModuleNotFoundCard />;
    }

    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <QueryLoadState
          columns={1}
          query={moduleQuery}
          loadingLabel="Loading modules"
          errorFallback="Modules could not be loaded."
        />
      </div>
    );
  }

  const module = moduleQuery.data;
  if (!module) {
    return <ManageModuleNotFoundCard />;
  }

  if (module.visibility !== "personal") {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <Card className="w-full max-w-lg bg-card">
          <CardHeader>
            <CardTitle>
              <h2 className="font-display text-lg leading-snug font-medium text-foreground">
                Catalog modules can&apos;t be edited.
              </h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Shared catalog modules are read-only. You can still study this module in Learn.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild className="min-h-11 min-w-11 px-4">
                <Link to="/modules/$moduleId" params={{ moduleId: module.id }}>
                  View in Learn
                </Link>
              </Button>
              <Button asChild variant="outline" className="min-h-11 min-w-11 px-4">
                <Link to="/create">Back to Create</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <ManageModuleRouteView key={module.id} module={module} />;
}

function ManageModuleNotFoundCard() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
      <Card className="w-full max-w-lg bg-card">
        <CardHeader>
          <CardTitle>
            <h2 className="font-display text-lg leading-snug font-medium text-foreground">
              Module not found
            </h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            This module doesn&apos;t exist or you don&apos;t have access to it.
          </p>
          <div>
            <Button asChild variant="outline" className="min-h-11 min-w-11 px-4">
              <Link to="/create">Back to Create</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
