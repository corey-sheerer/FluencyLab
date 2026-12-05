import { useMemo, useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import { ModuleLoadState } from "@/domains/catalog/components/ModuleLoadState";
import { ModulePage } from "@/domains/catalog/components/ModulePage";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { FlashcardsPage } from "@/domains/study/components/FlashcardsPage";
import { searchModules } from "@/domains/catalog/searchModules";
import { useGlobalModules } from "@/domains/catalog/useModules";
import { cn } from "@/lib/utils";

interface CatalogPageProps {
  onOpenedModule: (title: string | null) => void;
}

export function CatalogPage({ onOpenedModule }: CatalogPageProps) {
  const modulesQuery = useGlobalModules();
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<CatalogModule | null>(null);
  const [flashcardsResourceId, setFlashcardsResourceId] = useState<string | null>(null);
  const modules = modulesQuery.data;
  const visibleModules = useMemo(() => searchModules(modules ?? [], query), [modules, query]);

  function openModule(module: CatalogModule) {
    setOpened(module);
    onOpenedModule(module.title);
  }

  function closeModule() {
    setOpened(null);
    setFlashcardsResourceId(null);
    onOpenedModule(null);
  }

  if (opened && flashcardsResourceId) {
    return (
      <FlashcardsPage
        resourceId={flashcardsResourceId}
        onBack={() => {
          setFlashcardsResourceId(null);
          onOpenedModule(opened.title);
        }}
      />
    );
  }

  if (opened) {
    return (
      <ModulePage
        module={opened}
        onBack={closeModule}
        onOpenLaunch={(resourceId, launchId) => {
          if (launchId !== "flashcards") {
            return;
          }
          setFlashcardsResourceId(resourceId);
          onOpenedModule("Flashcards");
        }}
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5">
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

      <ModuleLoadState query={modulesQuery} />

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
    </div>
  );
}
