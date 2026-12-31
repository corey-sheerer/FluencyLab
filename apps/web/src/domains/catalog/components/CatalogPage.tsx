import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";

import { QueryLoadState } from "@/components/feedback/QueryLoadState";
import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { searchModules } from "@/domains/catalog/searchModules";
import { useGlobalModules } from "@/domains/catalog/useModules";
import { cn } from "@/lib/utils";

export interface CatalogPageProps {
  showTabs?: boolean;
  activeTab?: "catalog" | "library";
  onTabChange?: (tab: "catalog" | "library") => void;
  myLibrarySlot?: ReactNode;
}

const TAB_TRIGGER_CLASS =
  "min-h-11 min-w-11 flex-1 rounded-md px-3 py-2 text-sm font-medium data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm";

export function CatalogPage({
  showTabs = false,
  activeTab = "catalog",
  onTabChange,
  myLibrarySlot,
}: CatalogPageProps) {
  const navigate = useNavigate();
  const modulesQuery = useGlobalModules();
  const [query, setQuery] = useState("");
  const modules = modulesQuery.data;
  const visibleModules = useMemo(() => searchModules(modules ?? [], query), [modules, query]);

  function openModule(module: CatalogModule) {
    void navigate({ to: "/modules/$moduleId", params: { moduleId: module.id } });
  }

  const catalogContent = (
    <>
      <section className="flex flex-col gap-3">
        <label htmlFor="module-search" className="sr-only">
          Search modules
        </label>
        <input
          id="module-search"
          type="search"
          value={query}
          placeholder="Search modules"
          autoComplete="off"
          className={cn(
            "min-h-11 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground",
            "outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
          )}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
      </section>

      <QueryLoadState
        query={modulesQuery}
        loadingLabel="Loading modules"
        errorFallback="Modules could not be loaded."
      />

      {modulesQuery.isSuccess && (modules?.length ?? 0) === 0 ? (
        <p className="text-sm text-muted-foreground">No modules are in the catalog yet.</p>
      ) : null}

      {modulesQuery.isSuccess && (modules?.length ?? 0) > 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {visibleModules.length === 1 ? "1 module" : `${visibleModules.length} modules`}
        </p>
      ) : null}

      {modulesQuery.isSuccess && (modules?.length ?? 0) > 0 && visibleModules.length === 0 ? (
        <p className="text-sm text-muted-foreground">No modules match that search.</p>
      ) : null}

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {visibleModules.map((module) => (
          <li key={module.id} className="relative flex flex-col gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute top-1 right-1 min-h-11 min-w-11"
              aria-label={`Open ${module.title}`}
              onClick={() => {
                openModule(module);
              }}
            >
              <AppIcon icon="lucide:arrow-up-right" />
            </Button>
            <span className="flex w-full items-center gap-3 pr-10">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <AppIcon icon={resolvePermissiveIcon(module.visual_icon)} size={32} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="line-clamp-2 text-sm font-medium text-foreground">{module.title}</span>
                <span className="flex flex-wrap items-center gap-1">
                  {module.cefr_level ? <Badge>{module.cefr_level}</Badge> : null}
                  <Badge variant="secondary">
                    {module.resources.length === 1 ? "1 resource" : `${module.resources.length} resources`}
                  </Badge>
                </span>
              </span>
            </span>
            <span className="line-clamp-2 text-xs text-muted-foreground">{module.description}</span>
          </li>
        ))}
      </ul>
    </>
  );

  if (!showTabs) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5">
        {catalogContent}
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5">
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (value === "catalog" || value === "library") {
            onTabChange?.(value);
          }
        }}
        className="flex flex-col gap-4"
      >
        <TabsList className="grid h-auto w-full max-w-sm grid-cols-2 rounded-xl bg-muted p-1">
          <TabsTrigger value="catalog" className={TAB_TRIGGER_CLASS}>
            Catalog
          </TabsTrigger>
          <TabsTrigger value="library" className={TAB_TRIGGER_CLASS}>
            My Library
          </TabsTrigger>
        </TabsList>

        <TabsContent value="catalog" className="mt-0 flex flex-col gap-4">
          {catalogContent}
        </TabsContent>

        <TabsContent value="library" className="mt-0">
          {myLibrarySlot}
        </TabsContent>
      </Tabs>
    </div>
  );
}
