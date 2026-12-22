import { Link } from "@tanstack/react-router";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { cn } from "@/lib/utils";

export interface PersonalModulesGridProps {
  modules: readonly CatalogModule[];
  linkTo: "/modules/$moduleId" | "/create/modules/$moduleId";
  columns?: 2 | 3;
}

/**
 * Responsive grid of personal module cards linking either to study view (`/modules/$moduleId`)
 * or management view (`/create/modules/$moduleId`).
 */
export function PersonalModulesGrid({
  modules,
  linkTo,
  columns = 3,
}: PersonalModulesGridProps) {
  return (
    <ul
      className={cn(
        "grid grid-cols-1 gap-3 sm:grid-cols-2",
        columns === 3 && "lg:grid-cols-3",
      )}
    >
      {modules.map((module) => {
        const count = module.resources.length;
        return (
          <li key={module.id}>
            <Link
              to={linkTo}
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
                    <Badge
                      variant="outline"
                      className="gap-1"
                      aria-label="Personal, only visible to you"
                    >
                      <AppIcon icon="lucide:lock" size={12} />
                      Personal
                    </Badge>
                    {module.cefr_level ? <Badge>{module.cefr_level}</Badge> : null}
                    <Badge variant="secondary">
                      {count === 1 ? "1 resource" : `${count} resources`}
                    </Badge>
                  </div>
                </div>
              </div>
              <p className="line-clamp-2 text-xs text-muted-foreground">{module.description}</p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
