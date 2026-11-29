import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { resourceTypeLabel } from "@/domains/catalog/services";

interface ModulePageProps {
  module: CatalogModule;
  onBack: () => void;
}

export function ModulePage({ module, onBack }: ModulePageProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
      <Button type="button" variant="ghost" className="min-h-11 w-fit px-3" onClick={onBack}>
        <AppIcon icon="lucide:arrow-left" />
        Back to catalog
      </Button>
      <section className="flex items-start gap-3">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <AppIcon icon={resolvePermissiveIcon(module.visual_icon)} size={36} />
        </span>
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-base text-muted-foreground">{module.description}</p>
          {module.cefr_level ? <Badge className="w-fit">{module.cefr_level}</Badge> : null}
        </div>
      </section>
      <section aria-labelledby="module-resources-heading" className="flex flex-col gap-2">
        <h2 id="module-resources-heading" className="font-display text-xl text-foreground">
          Resources
        </h2>
        {module.resources.length === 0 ? (
          <p className="text-sm text-muted-foreground">This module has no resources yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {module.resources.map((resource) => (
              <li key={resource.id} className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-card px-3 py-2 ring-1 ring-foreground/10">
                <span className="text-sm font-medium text-foreground">{resource.title}</span>
                <Badge variant="outline">{resourceTypeLabel(resource.resource_type)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
