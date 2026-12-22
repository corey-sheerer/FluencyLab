import { Link } from "@tanstack/react-router";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { canAddResources } from "@/domains/catalog/moduleResources";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { cn } from "@/lib/utils";

export interface ModulePickerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resourceId: string;
  resourceTitle: string;
  modules: readonly CatalogModule[];
  onSelectModule: (module: CatalogModule) => void | Promise<void>;
  pendingModuleId?: string | null;
}

export function ModulePickerSheet({
  open,
  onOpenChange,
  resourceId,
  resourceTitle,
  modules,
  onSelectModule,
  pendingModuleId = null,
}: ModulePickerSheetProps) {
  const isAnyPending = Boolean(pendingModuleId);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <SheetContent side="bottom" className="max-h-[85dvh]">
          <SheetHeader className="border-b border-border">
            <SheetTitle>Add to module</SheetTitle>
            <SheetDescription className="truncate">{resourceTitle}</SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {modules.length === 0 ? (
              <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-background p-4">
                <p className="text-sm text-muted-foreground">
                  You don&apos;t have any personal modules yet.
                </p>
                <Button asChild className="min-h-11 w-full sm:w-fit">
                  <Link to="/create/module">Create module</Link>
                </Button>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {modules.map((module) => {
                  const isAlreadyAdded = module.resources.some((ref) => ref.id === resourceId);
                  const isFull = !canAddResources(module.resources.length, 1);
                  const isPendingRow = pendingModuleId === module.id;
                  const isDisabled = isAlreadyAdded || isFull || isAnyPending;
                  const count = module.resources.length;
                  const countLabel = count === 1 ? "1 resource" : `${count} resources`;

                  return (
                    <li key={module.id}>
                      <button
                        type="button"
                        disabled={isDisabled}
                        aria-busy={isPendingRow}
                        onClick={() => {
                          void onSelectModule(module);
                        }}
                        className={cn(
                          "flex min-h-11 w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors outline-none",
                          "hover:bg-accent/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                          "disabled:cursor-not-allowed disabled:opacity-60",
                        )}
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <AppIcon icon={resolvePermissiveIcon(module.visual_icon)} size={20} />
                        </span>

                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="truncate text-sm font-medium text-foreground">
                            {module.title}
                          </span>
                          <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            <span>{countLabel}</span>
                            {module.cefr_level ? (
                              <Badge variant="outline" className="h-4 px-1.5 text-[11px]">
                                {module.cefr_level}
                              </Badge>
                            ) : null}
                          </span>
                        </span>

                        {isPendingRow ? (
                          <span className="shrink-0 text-xs font-medium text-muted-foreground">
                            Adding…
                          </span>
                        ) : isAlreadyAdded ? (
                          <Badge variant="secondary" className="shrink-0 gap-1">
                            <AppIcon icon="lucide:check" size={12} />
                            Added
                          </Badge>
                        ) : isFull ? (
                          <Badge variant="outline" className="shrink-0">
                            Full
                          </Badge>
                        ) : (
                          <AppIcon
                            icon="lucide:plus"
                            size={16}
                            className="shrink-0 text-muted-foreground"
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </SheetContent>
      ) : null}
    </Sheet>
  );
}
