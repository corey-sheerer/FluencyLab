import { useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resourceTypeIcon, resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { studyLaunchesFor } from "@/domains/catalog/studyLaunches";

export interface ModulePageProps {
  module: CatalogModule;
  isAuthenticated?: boolean;
  onBack: () => void;
  onOpenLaunch: (resourceId: string, launchId: string) => void;
  onRequireSignIn?: (resourceId: string, launchId: string) => void;
}

export function ModulePage({
  module,
  isAuthenticated = true,
  onBack,
  onOpenLaunch,
  onRequireSignIn,
}: ModulePageProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const resourceCount = module.resources.length;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
      <Button type="button" variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2" onClick={onBack}>
        <AppIcon icon="lucide:arrow-left" />
        Back to catalog
      </Button>

      <section className="flex flex-col gap-2">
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
          <Badge variant="secondary">{resourceCount === 1 ? "1 resource" : `${resourceCount} resources`}</Badge>
        </div>
      </section>

      <section aria-labelledby="resources-heading" className="flex flex-col gap-3">
        <h2 id="resources-heading" className="font-display text-xl text-foreground">
          Resources
        </h2>
        {resourceCount === 0 ? (
          <p className="text-sm text-muted-foreground">This module has no resources yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {module.resources.map((resource) => {
              const launches = studyLaunchesFor(resource.resource_type);
              return (
                <li key={resource.id} className="flex flex-col gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10">
                  <div className="flex items-center gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <AppIcon icon={resourceTypeIcon(resource.resource_type)} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-xs text-muted-foreground">{resourceTypeLabel(resource.resource_type)}</span>
                      <span className="text-sm font-medium text-foreground">{resource.title}</span>
                    </span>
                  </div>
                  {launches.length > 0 ? (
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {launches.map((launch) => {
                        const requiresSignIn = launch.ready && !isAuthenticated;
                        const ariaLabel = requiresSignIn
                          ? `Sign in to open ${launch.label}`
                          : `Open ${launch.label}`;

                        return (
                          <li key={launch.id}>
                            <button
                              type="button"
                              aria-label={ariaLabel}
                              className="flex min-h-11 min-w-11 w-full flex-col rounded-lg bg-background p-3 text-left ring-1 ring-foreground/10 transition-colors hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                              onClick={() => {
                                if (!launch.ready) {
                                  setNotice(`${launch.label} is planned for later.`);
                                  return;
                                }
                                if (requiresSignIn && onRequireSignIn) {
                                  onRequireSignIn(resource.id, launch.id);
                                  return;
                                }
                                onOpenLaunch(resource.id, launch.id);
                              }}
                            >
                              <span className="flex w-full items-center justify-between gap-2">
                                <span className="flex items-center gap-2 text-base font-medium text-foreground">
                                  <AppIcon icon={launch.icon} />
                                  {launch.label}
                                </span>
                                {launch.ready ? (
                                  isAuthenticated ? (
                                    <span
                                      className="flex size-7 shrink-0 items-center justify-center text-muted-foreground"
                                      aria-hidden="true"
                                    >
                                      <AppIcon icon="lucide:arrow-up-right" />
                                    </span>
                                  ) : (
                                    <Badge variant="secondary" className="shrink-0 gap-1">
                                      <AppIcon icon="lucide:lock" size={12} />
                                      Sign in
                                    </Badge>
                                  )
                                ) : (
                                  <Badge variant="outline" className="shrink-0">
                                    Coming soon
                                  </Badge>
                                )}
                              </span>
                              <span className="mt-1 block text-sm text-muted-foreground">{launch.detail}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No study options are defined for this resource yet.
                    </p>
                  )}
                </li>
              );
            })}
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
