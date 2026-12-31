import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import { resolveResourceIcon, resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import type { CatalogResource } from "@/domains/catalog/schemas";
import type { PersonalLibraryItem } from "@/domains/catalog/unlinkedResources";
import { cn } from "@/lib/utils";

export interface PersonalLibraryGridProps {
  items: readonly PersonalLibraryItem[];
  moduleLinkTo: "/modules/$moduleId" | "/create/modules/$moduleId";
  columns?: 2 | 3;
  renderResourceActions: (resource: CatalogResource) => ReactNode;
}

/**
 * Unified, recency-sorted card grid rendering personal modules and standalone
 * personal resources with clear type badges and caller-provided resource actions.
 */
export function PersonalLibraryGrid({
  items,
  moduleLinkTo,
  columns = 3,
  renderResourceActions,
}: PersonalLibraryGridProps) {
  return (
    <ul
      className={cn(
        "grid grid-cols-1 gap-3 sm:grid-cols-2",
        columns === 3 && "lg:grid-cols-3",
      )}
    >
      {items.map((item) => {
        if (item.kind === "module") {
          const { module } = item;
          const count = module.resources.length;

          return (
            <li key={`module:${module.id}`}>
              <Link
                to={moduleLinkTo}
                params={{ moduleId: module.id }}
                className="flex h-full min-h-11 flex-col gap-2.5 rounded-xl bg-card p-3.5 ring-1 ring-foreground/10 transition-colors outline-none hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <AppIcon icon={resolvePermissiveIcon(module.visual_icon)} size={24} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="line-clamp-2 text-sm font-medium text-foreground">
                      {module.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge variant="secondary" className="gap-1">
                        <AppIcon icon="lucide:folder" size={12} />
                        Module
                      </Badge>
                      <Badge variant="outline">
                        {count === 1 ? "1 resource" : `${count} resources`}
                      </Badge>
                      {module.cefr_level ? <Badge>{module.cefr_level}</Badge> : null}
                    </div>
                  </div>
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">{module.description}</p>
              </Link>
            </li>
          );
        }

        const { resource } = item;
        const actions = renderResourceActions(resource);
        const hasActions =
          actions !== null &&
          actions !== undefined &&
          actions !== false &&
          (!Array.isArray(actions) || actions.length > 0);

        return (
          <li key={`resource:${resource.id}`}>
            <div className="flex h-full flex-col justify-between gap-3 rounded-xl bg-card p-3.5 ring-1 ring-foreground/10">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <AppIcon icon={resolveResourceIcon(resource)} size={24} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="line-clamp-2 text-sm font-medium text-foreground">
                    {resource.title}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge variant="secondary">
                      {resourceTypeLabel(resource.resource_type)}
                    </Badge>
                    {resource.cefr_level ? <Badge>{resource.cefr_level}</Badge> : null}
                  </div>
                </div>
              </div>

              {hasActions ? (
                <div className="flex flex-wrap items-center gap-2">{actions}</div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
