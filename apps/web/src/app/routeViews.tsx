import { Outlet, useNavigate, useParams, useRouterState, useSearch } from "@tanstack/react-router";
import { useMemo } from "react";

import { AppShell, type AppView } from "@/components/layout/AppShell";
import { studyTools } from "@/app/studyTools";
import { ModuleLoadState } from "@/domains/catalog/components/ModuleLoadState";
import { ModulePage } from "@/domains/catalog/components/ModulePage";
import { studySensesFromVocabulary, studySubtopicsFromVocabulary } from "@/app/toStudySenses";
import { useGlobalModules } from "@/domains/catalog/useModules";
import { useVocabularyResource } from "@/domains/catalog/useVocabularyResource";
import { ApiRequestError } from "@/lib/http/errors";

export function RootLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const modules = useGlobalModules();
  const view = shellView(pathname);
  const headerTitle = headerFor(pathname, modules.data);

  return (
    <AppShell view={view} headerTitle={headerTitle}>
      <Outlet />
    </AppShell>
  );
}

export function ModuleRoute() {
  const { moduleId } = useParams({ strict: false });
  const navigate = useNavigate();
  const modulesQuery = useGlobalModules();
  const module = modulesQuery.data?.find((item) => item.id === moduleId);

  if (!module) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <ModuleLoadState query={modulesQuery} />
        {modulesQuery.isSuccess ? <p className="text-sm text-muted-foreground">This module is not in the catalog.</p> : null}
      </div>
    );
  }

  return (
    <ModulePage
      module={module}
      onBack={() => {
        void navigate({ to: "/catalog" });
      }}
      onOpenLaunch={(resourceId, launchId) => {
        void navigate({
          to: "/resources/$resourceId/$toolId",
          params: { resourceId, toolId: launchId },
          search: { module: module.id },
        });
      }}
    />
  );
}

export function StudyRoute() {
  const { resourceId, toolId } = useParams({ strict: false });
  const { module: moduleId } = useSearch({ strict: false }) as { module?: string };
  const navigate = useNavigate();
  const tool = toolId ? studyTools[toolId] : undefined;
  const resourceQuery = useVocabularyResource(resourceId ?? "");
  const senses = useMemo(
    () => (resourceQuery.data ? studySensesFromVocabulary(resourceQuery.data) : []),
    [resourceQuery.data],
  );
  const subtopics = useMemo(
    () => (resourceQuery.data ? studySubtopicsFromVocabulary(resourceQuery.data) : []),
    [resourceQuery.data],
  );

  function onBack() {
    if (moduleId) {
      void navigate({ to: "/modules/$moduleId", params: { moduleId } });
      return;
    }
    void navigate({ to: "/catalog" });
  }

  if (!tool) {
    return (
      <div className="mx-auto flex w-full max-w-3xl px-4 py-5">
        <p className="text-sm text-muted-foreground">This study tool is not available.</p>
      </div>
    );
  }

  const Page = tool.Page;
  return (
    <Page
      title={resourceQuery.data?.title ?? ""}
      senses={senses}
      subtopics={subtopics}
      pending={resourceQuery.isPending}
      error={resourceQuery.isError ? errorMessage(resourceQuery.error) : null}
      onRetry={() => {
        void resourceQuery.refetch();
      }}
      onBack={onBack}
    />
  );
}

function shellView(pathname: string): AppView {
  if (pathname.startsWith("/services")) {
    return "services";
  }
  if (pathname.startsWith("/catalog") || pathname.startsWith("/modules/") || pathname.startsWith("/resources/")) {
    return "catalog";
  }
  return "home";
}

function headerFor(pathname: string, modules: ReturnType<typeof useGlobalModules>["data"]): string | null {
  if (pathname.startsWith("/modules/")) {
    const moduleId = pathname.split("/")[2] ?? "";
    return modules?.find((module) => module.id === moduleId)?.title ?? null;
  }
  if (pathname.startsWith("/resources/")) {
    const toolId = pathname.split("/")[3] ?? "";
    return studyTools[toolId]?.title ?? "Study";
  }
  return null;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.detail;
  }
  return "Words could not be loaded.";
}
