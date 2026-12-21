import { AppIcon } from "@/components/ui/AppIcon";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface CreateHierarchyExplainerProps {
  readonly className?: string;
}

export function CreateHierarchyExplainer({ className }: CreateHierarchyExplainerProps) {
  return (
    <Card className={cn("bg-card", className)}>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-stretch sm:gap-3">
        <div className="flex flex-1 items-start gap-3 rounded-lg border border-border bg-secondary/40 p-3.5">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <AppIcon icon="lucide:folder" size={18} />
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-base font-medium text-foreground">Module</h3>
            <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
              A thematic container or collection holding ordered{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-[0.75em] text-foreground">
                ResourceRef
              </code>{" "}
              links. Modules organize study paths and never duplicate resource content.
            </p>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="flex items-center justify-center text-muted-foreground sm:px-1"
        >
          <AppIcon icon="lucide:arrow-down" size={18} className="sm:hidden" />
          <AppIcon icon="lucide:arrow-right" size={18} className="hidden sm:inline-flex" />
        </div>

        <div className="flex flex-1 items-start gap-3 rounded-lg border border-border bg-accent/35 p-3.5">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <AppIcon icon="lucide:layers" size={18} />
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-base font-medium text-foreground">
              Learning Resource
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
              The actual study content — Vocabulary, Lyrics, Recipes, Stories, Lessons, or
              Exercises. Create one standalone or attach it to one or more Modules.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
