import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ModuleResourceRow } from "@/domains/catalog/components/ModuleResourceRow";
import type { CatalogModule } from "@/domains/catalog/schemas";

export interface ModulePageProps {
  module: CatalogModule;
  isAuthenticated?: boolean;
  canManage?: boolean;
  isMutating?: boolean;
  onBack: () => void;
  onOpenLaunch: (resourceId: string, launchId: string) => void;
  onRequireSignIn?: (resourceId: string, launchId: string) => void;
  onEditDetails?: () => void;
  onAddResource?: () => void;
  onMoveResource?: (index: number, direction: "up" | "down") => void;
  onDetachResource?: (resourceId: string) => void;
}

export function ModulePage({
  module,
  isAuthenticated = true,
  canManage = false,
  isMutating = false,
  onBack,
  onOpenLaunch,
  onRequireSignIn,
  onEditDetails,
  onAddResource,
  onMoveResource,
  onDetachResource,
}: ModulePageProps) {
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
        {canManage ? "Back to My Library" : "Back to catalog"}
      </Button>

      <section className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <p className="max-w-xl text-base text-muted-foreground">{module.description}</p>
          <div className="flex flex-wrap items-center gap-1">
            {module.cefr_level ? <Badge>{module.cefr_level}</Badge> : null}
            {module.curation_status === "private" ? (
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
        </div>

        {canManage ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11 w-fit shrink-0 gap-2 px-3"
            onClick={() => {
              onEditDetails?.();
            }}
          >
            <AppIcon icon="lucide:pencil" size={16} />
            Edit details
          </Button>
        ) : null}
      </section>

      <section aria-labelledby="resources-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="resources-heading" className="font-display text-xl text-foreground">
            Resources
          </h2>
          {canManage && resourceCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 min-w-11 gap-2 px-3"
              onClick={() => {
                onAddResource?.();
              }}
            >
              <AppIcon icon="lucide:plus" size={16} />
              Add resource
            </Button>
          ) : null}
        </div>

        {resourceCount === 0 ? (
          canManage ? (
            <Card className="bg-card">
              <CardHeader>
                <CardTitle>
                  <h3 className="font-display text-lg text-foreground">
                    Start building this module
                  </h3>
                </CardTitle>
                <CardDescription>
                  Add vocabulary or study items from your library or the catalog, or create a new
                  resource for this module.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button
                  type="button"
                  className="min-h-11 min-w-11 gap-2 px-4"
                  onClick={() => {
                    onAddResource?.();
                  }}
                >
                  <AppIcon icon="lucide:plus" size={16} />
                  Add existing resource
                </Button>
                <Button asChild variant="outline" className="min-h-11 min-w-11 px-4">
                  <Link to="/create/resources" search={{ module: module.id }}>
                    Create vocabulary
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <p className="text-sm text-muted-foreground">This module has no resources yet.</p>
          )
        ) : (
          <ul className="flex flex-col gap-3">
            {module.resources.map((resource, index) => (
              <ModuleResourceRow
                key={resource.id}
                resource={resource}
                index={index}
                totalCount={resourceCount}
                isAuthenticated={isAuthenticated}
                canManage={canManage}
                isMutating={isMutating}
                onOpenLaunch={onOpenLaunch}
                onRequireSignIn={onRequireSignIn}
                onPlannedLaunch={(launchLabel) => {
                  setNotice(`${launchLabel} is planned for later.`);
                }}
                onMove={onMoveResource}
                onDetach={onDetachResource}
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
