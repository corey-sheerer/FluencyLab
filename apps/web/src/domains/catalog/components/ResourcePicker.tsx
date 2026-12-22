import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ResourcePickerList, type ResourcePickerTab } from "@/domains/catalog/components/ResourcePickerList";
import { canAddResources } from "@/domains/catalog/moduleResources";
import { MAX_MODULE_RESOURCES, type CatalogResource, type ResourceRef } from "@/domains/catalog/schemas";
import { searchResources } from "@/domains/catalog/unlinkedResources";
import { useGlobalResources, usePersonalResources } from "@/domains/catalog/useResources";

export interface ResourcePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingResourceIds: readonly string[];
  onConfirm: (selected: ResourceRef[]) => void | Promise<void>;
  isSubmitting?: boolean;
  createResourceModuleId?: string;
  showCreateResourceLink?: boolean;
  title?: string;
}

const TAB_TRIGGER_CLASS =
  "min-h-11 min-w-11 flex-1 rounded-md px-3 py-2 text-sm font-medium data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm";

function toResourceRef(resource: CatalogResource): ResourceRef {
  return { id: resource.id, resource_type: resource.resource_type, title: resource.title };
}

function formatConfirmLabel(count: number): string {
  if (count === 0) return "Add resources";
  if (count === 1) return "Add 1 resource";
  return `Add ${count} resources`;
}

type ResourcePickerSheetContentProps = Omit<ResourcePickerProps, "open" | "onOpenChange"> & {
  isSubmitting: boolean;
  showCreateResourceLink: boolean;
  title: string;
};

function ResourcePickerSheetContent({
  existingResourceIds,
  onConfirm,
  isSubmitting,
  createResourceModuleId,
  showCreateResourceLink,
  title,
}: ResourcePickerSheetContentProps) {
  const [selectedTab, setSelectedTab] = useState<ResourcePickerTab | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedResources, setSelectedResources] = useState<Map<string, CatalogResource>>(() => new Map());

  const personalQuery = usePersonalResources({ enabled: true });
  const hasZeroPersonal = personalQuery.isSuccess && personalQuery.data.length === 0;
  const effectiveTab: ResourcePickerTab = selectedTab ?? (hasZeroPersonal ? "catalog" : "personal");

  const globalQuery = useGlobalResources({ enabled: effectiveTab === "catalog" });
  const activeQuery = effectiveTab === "personal" ? personalQuery : globalQuery;

  const existingIds = useMemo(() => new Set(existingResourceIds), [existingResourceIds]);
  const selectedIds = useMemo(() => new Set(selectedResources.keys()), [selectedResources]);
  const isAtLimit = !canAddResources(existingIds.size, selectedResources.size + 1);

  const activeItems = useMemo(() => activeQuery.data ?? [], [activeQuery.data]);
  const filteredItems = useMemo(() => searchResources(activeItems, searchQuery), [activeItems, searchQuery]);

  function handleToggleResource(resource: CatalogResource) {
    if (isSubmitting || existingIds.has(resource.id)) return;
    setSelectedResources((prev) => {
      const next = new Map(prev);
      if (next.has(resource.id)) {
        next.delete(resource.id);
        return next;
      }
      if (!canAddResources(existingIds.size, prev.size + 1)) return prev;
      next.set(resource.id, resource);
      return next;
    });
  }

  function handleConfirm() {
    if (selectedResources.size === 0 || isSubmitting) return;
    void onConfirm(Array.from(selectedResources.values(), toResourceRef));
  }

  const selectedCount = selectedResources.size;

  return (
    <SheetContent side="bottom" className="max-h-[85dvh]">
      <SheetHeader className="border-b border-border">
        <SheetTitle>{title}</SheetTitle>
        <SheetDescription className="sr-only">
          Choose resources from your personal library or the catalog to add to this module.
        </SheetDescription>
      </SheetHeader>

      <Tabs
        value={effectiveTab}
        onValueChange={(value) => {
          if (value === "personal" || value === "catalog") setSelectedTab(value);
        }}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <div className="flex shrink-0 flex-col gap-3 border-b border-border px-4 py-3">
          <TabsList className="grid h-auto w-full grid-cols-2 rounded-xl bg-muted p-1">
            <TabsTrigger value="personal" className={TAB_TRIGGER_CLASS}>
              My Resources
            </TabsTrigger>
            <TabsTrigger value="catalog" className={TAB_TRIGGER_CLASS}>
              Catalog
            </TabsTrigger>
          </TabsList>

          <div className="relative">
            <AppIcon
              icon="lucide:search"
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              aria-label="Search resources"
              placeholder="Search by title"
              className="min-h-11 pr-11 pl-9 text-base [&::-webkit-search-cancel-button]:appearance-none"
            />
            {searchQuery.length > 0 ? (
              <button
                type="button"
                aria-label="Clear resource search"
                onClick={() => setSearchQuery("")}
                className="absolute top-1/2 right-0 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <AppIcon icon="lucide:x" size={16} />
              </button>
            ) : null}
          </div>

          {hasZeroPersonal && effectiveTab === "catalog" && showCreateResourceLink ? (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>You don&apos;t have any personal resources yet.</span>
              <Link
                to="/create/resources"
                search={createResourceModuleId ? { module: createResourceModuleId } : undefined}
                className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                Create your own resource
              </Link>
            </div>
          ) : null}

          {isAtLimit ? (
            <p role="status" className="text-xs font-medium text-muted-foreground">
              {`Modules can hold up to ${MAX_MODULE_RESOURCES} resources.`}
            </p>
          ) : null}
        </div>

        <TabsContent value={effectiveTab} className="mt-0 min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <ResourcePickerList
            activeTab={effectiveTab}
            isPending={activeQuery.isPending}
            isError={activeQuery.isError}
            error={activeQuery.error}
            onRetry={() => {
              void activeQuery.refetch();
            }}
            totalCount={activeItems.length}
            resources={filteredItems}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery("")}
            existingIds={existingIds}
            selectedIds={selectedIds}
            isAtLimit={isAtLimit}
            isSubmitting={isSubmitting}
            onToggleResource={handleToggleResource}
            createResourceModuleId={createResourceModuleId}
            showCreateResourceLink={showCreateResourceLink}
          />
        </TabsContent>
      </Tabs>

      <SheetFooter className="border-t border-border bg-card">
        <Button
          type="button"
          className="min-h-11 w-full"
          disabled={selectedCount === 0 || isSubmitting}
          aria-busy={isSubmitting}
          onClick={handleConfirm}
        >
          {formatConfirmLabel(selectedCount)}
        </Button>
      </SheetFooter>
    </SheetContent>
  );
}

export function ResourcePicker({
  open,
  onOpenChange,
  isSubmitting = false,
  showCreateResourceLink = true,
  title = "Add resources",
  ...rest
}: ResourcePickerProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <ResourcePickerSheetContent
          {...rest}
          isSubmitting={isSubmitting}
          showCreateResourceLink={showCreateResourceLink}
          title={title}
        />
      ) : null}
    </Sheet>
  );
}
