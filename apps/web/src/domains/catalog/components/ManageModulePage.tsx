import { Link } from "@tanstack/react-router";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import { ManageModuleResourceRow } from "@/domains/catalog/components/ManageModuleResourceRow";
import type { CatalogModule } from "@/domains/catalog/schemas";

export interface ManageModulePageProps {
  module: CatalogModule;
  isMutating: boolean;
  onEditDetails: () => void;
  onAddResource: () => void;
  onMoveResource: (index: number, direction: "up" | "down") => void;
  onDetachResource: (resourceId: string) => void;
}

/**
 * Create-workspace module management view for personal modules: metadata summary,
 * study link, empty-state onboarding, and ordered resource management list.
 */
export function ManageModulePage({
  module,
  isMutating,
  onEditDetails,
  onAddResource,
  onMoveResource,
  onDetachResource,
}: ManageModulePageProps) {
  const resourceCount = module.resources.length;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
      <Button asChild variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2">
        <Link to="/create">
          <AppIcon icon="lucide:arrow-left" size={18} className="shrink-0" />
          Back to Create
        </Link>
      </Button>

      <Card className="bg-card">
        <CardContent className="flex flex-col gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <AppIcon icon={resolvePermissiveIcon(module.visual_icon)} size={22} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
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
                  {resourceCount === 1 ? "1 resource" : `${resourceCount} resources`}
                </Badge>
              </div>
              <p className="text-sm leading-relaxed break-words text-muted-foreground">
                {module.description}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 min-w-11 gap-2 px-4"
              onClick={onEditDetails}
            >
              <AppIcon icon="lucide:pencil" size={16} />
              Edit details
            </Button>
            <Button
              asChild
              variant={resourceCount > 0 ? "default" : "outline"}
              className="min-h-11 min-w-11 gap-2 px-4"
            >
              <Link to="/modules/$moduleId" params={{ moduleId: module.id }}>
                <AppIcon icon="lucide:book-open" size={16} />
                Study module
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <section aria-labelledby="manage-resources-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="manage-resources-heading" className="font-display text-xl text-foreground">
            Resources
          </h2>
          {resourceCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 min-w-11 gap-2 px-3"
              onClick={onAddResource}
            >
              <AppIcon icon="lucide:plus" size={16} />
              Add resource
            </Button>
          ) : null}
        </div>

        {resourceCount === 0 ? (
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
                onClick={onAddResource}
              >
                <AppIcon icon="lucide:plus" size={16} />
                Add existing resource
              </Button>
              <Button asChild variant="outline" className="min-h-11 min-w-11 px-4">
                <Link to="/create/resources/vocabulary" search={{ module: module.id }}>
                  Create vocabulary
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <ol className="flex flex-col gap-3">
            {module.resources.map((resource, index) => (
              <ManageModuleResourceRow
                key={resource.id}
                resource={resource}
                index={index}
                totalCount={resourceCount}
                isMutating={isMutating}
                onMove={onMoveResource}
                onDetach={onDetachResource}
              />
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
