import type { ReactNode } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface CreateModulesPanelProps {
  readonly modulesSlot?: ReactNode;
}

const PLANNED_MODULE_FIELDS: ReadonlyArray<{
  readonly label: string;
  readonly detail: string;
}> = [
  { label: "Title", detail: "Short, recognizable name for the study path" },
  { label: "Description", detail: "Brief context for what this collection covers" },
  { label: "Target Language", detail: "BCP-47 language tag (e.g., es-419)" },
  { label: "CEFR Level", detail: "Optional proficiency target (A1–C2)" },
  { label: "Icon", detail: "Visual emblem shown on module cards" },
  {
    label: "Attached Learning Resources",
    detail: "Ordered ResourceRef links without duplicating content",
  },
];

export function CreateModulesPanel({ modulesSlot }: CreateModulesPanelProps) {
  return (
    <div className="flex flex-col gap-4">
      <Card className="bg-secondary/35">
        <CardContent className="flex items-start gap-3 text-sm text-muted-foreground">
          <AppIcon icon="lucide:info" size={18} className="mt-0.5 text-primary" />
          <div className="flex flex-col gap-1">
            <p className="text-foreground">
              A <strong>Module</strong> groups related Learning Resources into an ordered study
              sequence using lightweight{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">ResourceRef</code> pointers.
            </p>
            <p>
              Creating a Module is optional — you can start by creating a Learning Resource directly
              and organize it into one or more Modules later.
            </p>
          </div>
        </CardContent>
      </Card>

      {modulesSlot !== undefined ? (
        modulesSlot
      ) : (
        <Card>
          <CardHeader className="border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
                  <AppIcon icon="lucide:folder-plus" size={18} />
                </span>
                <CardTitle>
                  <h3 className="font-display text-lg leading-snug font-medium">Module Builder</h3>
                </CardTitle>
              </div>
              <Badge variant="secondary">Coming soon</Badge>
            </div>
            <CardDescription>
              Read-only preview of the planned Module fields before personal Module persistence is
              enabled.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {PLANNED_MODULE_FIELDS.map((field) => (
                <div
                  key={field.label}
                  className="flex flex-col gap-1 rounded-lg border border-dashed border-border bg-muted/35 p-3"
                >
                  <dt className="text-xs font-medium text-foreground">{field.label}</dt>
                  <dd className="text-xs text-muted-foreground">{field.detail}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
