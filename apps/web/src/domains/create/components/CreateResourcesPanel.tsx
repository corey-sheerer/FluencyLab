import { Fragment, useId, useState, type ReactNode } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import type {
  CreateModuleContext,
  CreateResourceDetailSlotProps,
  CreateResourceOption,
  CreateResourceType,
} from "../types";

export interface CreateAvailableOptionRenderProps {
  readonly option: CreateResourceOption;
  readonly moduleContext: CreateModuleContext | null;
  readonly className: string;
  readonly children: ReactNode;
}

export interface CreateResourcesPanelProps {
  readonly resourceOptions: readonly CreateResourceOption[];
  readonly moduleContext?: CreateModuleContext | null;
  readonly onClearModuleContext?: () => void;
  readonly resourceDetailSlot?: (props: CreateResourceDetailSlotProps) => ReactNode;
  readonly renderAvailableOption?: (props: CreateAvailableOptionRenderProps) => ReactNode;
}

function resolveInitialResourceType(
  resourceOptions: readonly CreateResourceOption[],
): CreateResourceType {
  const primary = resourceOptions.find((option) => option.isPrimary);
  if (primary !== undefined) {
    return primary.resourceType;
  }
  const vocabulary = resourceOptions.find((option) => option.resourceType === "vocabulary");
  if (vocabulary !== undefined) {
    return vocabulary.resourceType;
  }
  const first = resourceOptions[0];
  return first !== undefined ? first.resourceType : "vocabulary";
}

function resolveModuleLabel(moduleContext: CreateModuleContext): string {
  const trimmed = moduleContext.title?.trim();
  if (trimmed !== undefined && trimmed.length > 0) {
    return trimmed;
  }
  return moduleContext.id;
}

export function CreateResourcesPanel({
  resourceOptions,
  moduleContext = null,
  onClearModuleContext,
  resourceDetailSlot,
  renderAvailableOption,
}: CreateResourcesPanelProps) {
  const detailHeadingId = useId();
  const [selectedType, setSelectedType] = useState<CreateResourceType>(() =>
    resolveInitialResourceType(resourceOptions),
  );

  const selected =
    resourceOptions.find((option) => option.resourceType === selectedType) ?? resourceOptions[0];

  const activeModuleLabel = moduleContext ? resolveModuleLabel(moduleContext) : null;

  return (
    <div className="flex flex-col gap-5">
      {moduleContext && activeModuleLabel ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/8 px-4 py-2 text-sm text-foreground"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <AppIcon icon="lucide:folder-plus" size={18} className="text-primary" />
            <span className="truncate font-medium">Linking to module: {activeModuleLabel}</span>
          </div>
          {onClearModuleContext ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Clear module link"
              className="min-h-11 min-w-11 shrink-0"
              onClick={onClearModuleContext}
            >
              <AppIcon icon="lucide:x" size={18} />
            </Button>
          ) : null}
        </div>
      ) : null}

      {resourceOptions.length > 0 ? (
        <div
          role="group"
          aria-label="Learning Resource types"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {resourceOptions.map((option) => {
            const isSelected = selected?.resourceType === option.resourceType;
            const tileClassName = cn(
              "flex min-h-11 w-full cursor-pointer flex-col items-start gap-2.5 rounded-xl border p-4 text-left transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              isSelected
                ? "border-primary bg-primary/6 ring-2 ring-primary/25"
                : "border-border bg-card hover:border-primary/40 hover:bg-accent/35",
            );
            const tileChildren = (
              <>
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-medium text-foreground">
                    <AppIcon
                      icon={option.icon}
                      size={18}
                      className={isSelected ? "text-primary" : "text-muted-foreground"}
                    />
                    <span className="font-display text-base">{option.label}</span>
                  </span>
                  <Badge variant={option.isAvailable ? "default" : "secondary"}>
                    {option.badge}
                  </Badge>
                </span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  {option.summary}
                </span>
              </>
            );

            if (option.isAvailable && renderAvailableOption) {
              return (
                <Fragment key={option.resourceType}>
                  {renderAvailableOption({
                    option,
                    moduleContext: moduleContext ?? null,
                    className: tileClassName,
                    children: tileChildren,
                  })}
                </Fragment>
              );
            }

            return (
              <button
                key={option.resourceType}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedType(option.resourceType)}
                className={tileClassName}
              >
                {tileChildren}
              </button>
            );
          })}
        </div>
      ) : null}

      {selected ? (
        <section aria-labelledby={detailHeadingId}>
          <Card>
            <CardHeader className="gap-2 border-b border-border pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <AppIcon icon={selected.icon} size={18} />
                  </span>
                  <CardTitle>
                    <h3 id={detailHeadingId} className="font-display text-lg leading-snug font-medium">
                      {selected.label}
                    </h3>
                  </CardTitle>
                </div>
                <Badge variant={selected.isAvailable ? "default" : "secondary"}>
                  {selected.badge}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">{selected.summary}</p>
            </CardHeader>

            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Study tools unlocked
                </h4>
                <ul className="flex flex-wrap gap-2">
                  {selected.studyTools.map((tool) => (
                    <li
                      key={tool.id}
                      className="inline-flex items-center gap-2 rounded-lg border border-border bg-secondary/45 px-3 py-1.5 text-xs text-foreground"
                    >
                      <AppIcon icon={tool.icon} size={15} className="text-primary" />
                      <span>{tool.label}</span>
                      <Badge variant={tool.ready ? "secondary" : "outline"}>
                        {tool.ready ? "Ready" : "Coming soon"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-start gap-2 rounded-lg bg-muted/50 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                <AppIcon icon="lucide:info" size={16} className="mt-0.5 text-primary" />
                <p>
                  {activeModuleLabel
                    ? `This Learning Resource will attach to "${activeModuleLabel}", and can still be studied standalone or linked to other Modules.`
                    : "Learning Resources can be created standalone and studied immediately, or attached to one or more Modules later."}
                </p>
              </div>

              {resourceDetailSlot ? (
                resourceDetailSlot({
                  selectedResource: selected,
                  moduleContext: moduleContext ?? null,
                })
              ) : (
                <div className="rounded-lg border border-dashed border-border bg-muted/35 p-4 text-sm text-muted-foreground">
                  <div className="flex items-start gap-2.5">
                    <AppIcon icon="lucide:sparkles" size={17} className="mt-0.5 text-primary" />
                    <p>{selected.placeholderNote}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </section>
      ) : (
        <Card>
          <CardContent className="text-sm text-muted-foreground">
            No Learning Resource types are currently configured.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
