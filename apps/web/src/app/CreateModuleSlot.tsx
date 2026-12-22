import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/domains/auth/authContext";
import { ModuleForm } from "@/domains/catalog/components/ModuleForm";
import { ResourcePicker } from "@/domains/catalog/components/ResourcePicker";
import { mergeResourceRefs, removeResourceRef } from "@/domains/catalog/moduleResources";
import { resourceTypeIcon } from "@/domains/catalog/resourceTypes";
import type { CreateModuleInput, ResourceRef } from "@/domains/catalog/schemas";
import { useCreateModule } from "@/domains/catalog/useCreateModule";

export function CreateModuleSlot() {
  const { status } = useAuth();
  const createModule = useCreateModule();
  const navigate = useNavigate();
  const [isResourcesOpen, setIsResourcesOpen] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [selectedResources, setSelectedResources] = useState<ResourceRef[]>([]);

  if (status === "initializing") {
    return (
      <Card role="status" aria-label="Loading module form" aria-busy="true" className="w-full max-w-xl bg-card">
        <CardHeader>
          <Skeleton className="h-6 w-40" />
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-11 w-full" />
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-24 w-full" />
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-28" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-11 w-14 rounded-full" />
              <Skeleton className="h-11 w-11 rounded-full" />
              <Skeleton className="h-11 w-11 rounded-full" />
              <Skeleton className="h-11 w-11 rounded-full" />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-12" />
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Skeleton className="h-11 w-24" />
            <Skeleton className="h-12 w-36" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (status === "unauthenticated") {
    return (
      <Card className="w-full max-w-xl bg-card">
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
              <AppIcon icon="lucide:lock" size={20} />
            </span>
            <CardTitle>
              <h2 className="font-display text-lg leading-snug font-medium text-foreground">
                Create a personal module
              </h2>
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Personal modules are saved privately to your My Library so you can organize study
            resources across devices. Sign in to create a module.
          </p>
          <div>
            <Button asChild className="min-h-11 min-w-11 w-full px-5 sm:w-fit">
              <Link to="/login" search={{ redirect: "/create/module" }}>
                Sign in
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const resourcesCue =
    selectedResources.length > 0 ? `${selectedResources.length} linked` : "Optional";

  const resourcesSection = (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-3">
      <button
        type="button"
        aria-expanded={isResourcesOpen}
        onClick={() => setIsResourcesOpen((prev) => !prev)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm font-medium text-foreground transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span>Link existing resources</span>
        <span className="inline-flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
          <span>{resourcesCue}</span>
          <AppIcon icon={isResourcesOpen ? "lucide:chevron-up" : "lucide:chevron-down"} size={16} />
        </span>
      </button>

      {isResourcesOpen ? (
        <div className="flex flex-col gap-3 px-2 pb-1">
          {selectedResources.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {selectedResources.map((resource) => (
                <li
                  key={resource.id}
                  className="flex min-h-11 items-center gap-2.5 rounded-lg border border-border bg-card pl-3 pr-1"
                >
                  <AppIcon
                    icon={resourceTypeIcon(resource.resource_type)}
                    size={16}
                    className="shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                    {resource.title}
                  </span>
                  <button
                    type="button"
                    disabled={createModule.isPending}
                    aria-label={`Remove ${resource.title}`}
                    onClick={() => {
                      setSelectedResources((prev) => removeResourceRef(prev, resource.id).next);
                    }}
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
                  >
                    <AppIcon icon="lucide:x" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <Button
            type="button"
            variant="outline"
            disabled={createModule.isPending}
            onClick={() => setIsPickerOpen(true)}
            className="min-h-11 w-full justify-center gap-2 sm:w-fit"
          >
            <AppIcon icon="lucide:plus" size={16} />
            Browse resources
          </Button>
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      <ModuleForm
        headingLevel="h2"
        isSubmitting={createModule.isPending}
        submitError={createModule.error}
        resourcesSlot={resourcesSection}
        onSubmit={async (values) => {
          const input: CreateModuleInput =
            selectedResources.length > 0
              ? { ...values, resource_ids: selectedResources.map((r) => r.id) }
              : values;
          try {
            const created = await createModule.mutateAsync(input);
            toast.success("Created in My Library");
            await navigate({
              to: "/create/modules/$moduleId",
              params: { moduleId: created.id },
              replace: true,
            });
          } catch {
            // Request errors are exposed on createModule.error and rendered by ModuleForm.
          }
        }}
        onCancel={() => {
          void navigate({
            to: "/create",
            replace: true,
          });
        }}
      />

      <ResourcePicker
        open={isPickerOpen}
        onOpenChange={setIsPickerOpen}
        existingResourceIds={selectedResources.map((r) => r.id)}
        showCreateResourceLink={false}
        onConfirm={(added) => {
          setSelectedResources((prev) => mergeResourceRefs(prev, added));
          setIsPickerOpen(false);
        }}
      />
    </>
  );
}
