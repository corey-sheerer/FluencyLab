import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ModuleResourceRow } from "@/domains/catalog/components/ModuleResourceRow";
import type { CatalogModule } from "@/domains/catalog/schemas";

export interface ModulePageProps {
  module: CatalogModule;
  isAuthenticated?: boolean;
  isPersonal?: boolean;
  onBack: () => void;
  onOpenLaunch: (resourceId: string, launchId: string) => void;
  onRequireSignIn?: (resourceId: string, launchId: string) => void;
}

/**
 * Strictly read-only study view for `/modules/$moduleId`, rendering module metadata,
 * study launches, and a single subtle Create cross-link for signed-in personal module owners.
 */
export function ModulePage({
  module,
  isAuthenticated = true,
  isPersonal = false,
  onBack,
  onOpenLaunch,
  onRequireSignIn,
}: ModulePageProps) {
  const resourcesHeadingId = useId();
  const [notice, setNotice] = useState<string | null>(null);
  const resourceCount = module.resources.length;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 min-w-11 w-fit gap-2 px-2"
        onClick={onBack}
      >
        <AppIcon icon="lucide:arrow-left" />
        {isPersonal ? "Back to My Library" : "Back to catalog"}
      </Button>

      <section className="flex flex-col gap-2">
        <p className="max-w-xl text-base text-muted-foreground">{module.description}</p>
        <div className="flex flex-wrap items-center gap-1">
          {module.cefr_level ? <Badge>{module.cefr_level}</Badge> : null}
          {isPersonal ? (
            <Badge
              variant="outline"
              className="gap-1"
              aria-label="Personal, only visible to you"
            >
              <AppIcon icon="lucide:lock" size={12} />
              Personal
            </Badge>
          ) : null}
          <Badge variant="secondary">
            {resourceCount === 1 ? "1 resource" : `${resourceCount} resources`}
          </Badge>
        </div>
      </section>

      <section aria-labelledby={resourcesHeadingId} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={resourcesHeadingId} className="font-display text-xl text-foreground">
            Resources
          </h2>
          {isPersonal && resourceCount > 0 ? (
            <Button
              asChild
              variant="ghost"
              className="min-h-11 text-muted-foreground hover:text-foreground"
            >
              <Link to="/create/modules/$moduleId" params={{ moduleId: module.id }}>
                Manage in Create
              </Link>
            </Button>
          ) : null}
        </div>

        {resourceCount === 0 ? (
          isPersonal ? (
            <Card className="bg-card">
              <CardHeader>
                <CardTitle>
                  <h3 className="font-display text-lg text-foreground">No resources yet</h3>
                </CardTitle>
                <CardDescription>
                  Add vocabulary or study items to this module from your Create workspace.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild className="min-h-11 min-w-11 px-4">
                  <Link to="/create/modules/$moduleId" params={{ moduleId: module.id }}>
                    Add resources in Create
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <p className="text-sm text-muted-foreground">This module has no resources yet.</p>
          )
        ) : (
          <ul className="flex flex-col gap-3">
            {module.resources.map((resource) => (
              <ModuleResourceRow
                key={resource.id}
                resource={resource}
                isAuthenticated={isAuthenticated}
                onOpenLaunch={onOpenLaunch}
                onRequireSignIn={onRequireSignIn}
                onPlannedLaunch={(launchLabel) => {
                  setNotice(`${launchLabel} is planned for later.`);
                }}
              />
            ))}
          </ul>
        )}
      </section>

      {notice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
