import { useMemo } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import { resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { useGlobalModules } from "@/domains/catalog/useModules";
import { ModuleLoadState } from "@/domains/catalog/components/ModuleLoadState";

export function HomePage() {
  const modulesQuery = useGlobalModules();
  const modules = modulesQuery.data;
  const recent = useMemo(() => recentModules(modules ?? []), [modules]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-5">
      <p className="max-w-xl text-base text-muted-foreground">
        Recent activity from the catalog. Study sessions will appear here after you practice.
      </p>

      <section aria-labelledby="recent-heading" className="flex flex-col gap-3">
        <h2 id="recent-heading" className="font-display text-xl text-foreground">
          Recent activity
        </h2>
        <ModuleLoadState query={modulesQuery} />
        {modulesQuery.isSuccess && recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">No recent activity yet.</p>
        ) : null}
        {recent.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {recent.map((module) => (
              <li
                key={module.id}
                className="flex min-h-11 items-center gap-3 rounded-xl bg-card px-3 py-2 ring-1 ring-foreground/10"
              >
                <AppIcon icon={resolvePermissiveIcon(module.visual_icon)} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">{module.title}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {activityDetail(module)} · Updated {module.updated_at.slice(0, 10)}
                  </span>
                </span>
                {module.cefr_level ? <Badge>{module.cefr_level}</Badge> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

function recentModules(modules: readonly CatalogModule[]): CatalogModule[] {
  return [...modules].sort((left, right) => right.updated_at.localeCompare(left.updated_at)).slice(0, 6);
}

function activityDetail(module: CatalogModule): string {
  const first = module.resources[0];
  if (!first) {
    return "No resources yet";
  }
  const extra = module.resources.length - 1;
  const label = resourceTypeLabel(first.resource_type);
  return extra > 0 ? `${label} and ${extra} more` : label;
}
