import { getRouteApi, useNavigate, useRouterState } from "@tanstack/react-router";
import { type ReactElement, useEffect, useMemo } from "react";

import { studyTools } from "@/app/studyTools";
import { studySensesFromVocabulary, studySubtopicsFromVocabulary } from "@/app/toStudySenses";
import { useAuth } from "@/domains/auth/authContext";
import { buildLoginRedirectTarget } from "@/domains/auth/redirectPath";
import { useVocabularyResource } from "@/domains/catalog/useVocabularyResource";
import { getApiErrorMessage } from "@/lib/http/errors";

const studyRouteApi = getRouteApi("/resources/$resourceId/$toolId");

export function StudyRoute(): ReactElement {
  const { resourceId, toolId } = studyRouteApi.useParams();
  const { module: moduleId, from } = studyRouteApi.useSearch();
  const navigate = useNavigate();
  const location = useRouterState({ select: (state) => state.location });
  const { status } = useAuth();
  const tool = toolId ? studyTools[toolId] : undefined;
  const shouldLoadResource = Boolean(tool) && status === "authenticated";
  const resourceQuery = useVocabularyResource(resourceId, { enabled: shouldLoadResource });

  useEffect(() => {
    if (!tool || status !== "unauthenticated" || !location.pathname.startsWith("/resources/")) {
      return;
    }
    const redirect = buildLoginRedirectTarget(location.pathname, location.searchStr);
    void navigate({
      to: "/login",
      search: redirect !== "/" ? { redirect } : {},
      replace: true,
    });
  }, [tool, status, location.pathname, location.searchStr, navigate]);

  const senses = useMemo(
    () => (resourceQuery.data ? studySensesFromVocabulary(resourceQuery.data) : []),
    [resourceQuery.data],
  );
  const subtopics = useMemo(
    () => (resourceQuery.data ? studySubtopicsFromVocabulary(resourceQuery.data) : []),
    [resourceQuery.data],
  );

  const backLabel = moduleId
    ? "Back to module"
    : from === "library"
      ? "Back to My Library"
      : "Back to catalog";

  function onBack() {
    if (moduleId) {
      void navigate({ to: "/modules/$moduleId", params: { moduleId } });
      return;
    }
    if (from === "library") {
      void navigate({ to: "/catalog", search: { tab: "library" } });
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

  if (status !== "authenticated") {
    return (
      <Page
        title=""
        senses={[]}
        subtopics={[]}
        pending={true}
        error={null}
        onRetry={() => {}}
        onBack={onBack}
        backLabel={backLabel}
      />
    );
  }

  return (
    <Page
      title={resourceQuery.data?.title ?? ""}
      senses={senses}
      subtopics={subtopics}
      pending={resourceQuery.isPending}
      error={
        resourceQuery.isError
          ? getApiErrorMessage(resourceQuery.error, "Words could not be loaded.")
          : null
      }
      onRetry={() => {
        void resourceQuery.refetch();
      }}
      onBack={onBack}
      backLabel={backLabel}
    />
  );
}
