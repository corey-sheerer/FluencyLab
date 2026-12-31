import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import type { ReactElement } from "react";

import { CreateLibrarySlot } from "@/app/CreateLibrarySlot";
import { CreateModuleSlot } from "@/app/CreateModuleSlot";
import { CREATE_RESOURCE_OPTIONS } from "@/app/createResourceOptions";
import { CreateVocabularySlot } from "@/app/CreateVocabularySlot";
import { ManageModuleScreen } from "@/app/ManageModuleRoute";
import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/domains/auth/authContext";
import { useModule } from "@/domains/catalog/useModule";
import { CreatePage } from "@/domains/create/components/CreatePage";
import { CreateResourcesPanel } from "@/domains/create/components/CreateResourcesPanel";

const manageModuleRouteApi = getRouteApi("/create/modules/$moduleId");
const createResourcesRouteApi = getRouteApi("/create/resources");
const createVocabularyRouteApi = getRouteApi("/create/resources/vocabulary");

export function CreateHubRoute(): ReactElement {
  const { status } = useAuth();
  return (
    <CreatePage
      isSignedOut={status === "unauthenticated"}
      librarySlot={<CreateLibrarySlot />}
    />
  );
}

export function CreateModuleRoute(): ReactElement {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-5">
      <Button asChild variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2">
        <Link to="/create">
          <AppIcon icon="lucide:arrow-left" size={18} className="shrink-0" />
          Back to Create
        </Link>
      </Button>
      <CreateModuleSlot />
    </div>
  );
}

export function ManageModuleRoute(): ReactElement {
  const { moduleId } = manageModuleRouteApi.useParams();
  return <ManageModuleScreen moduleId={moduleId} />;
}

export function CreateResourcesRoute(): ReactElement {
  const { module: moduleId } = createResourcesRouteApi.useSearch();
  const navigate = useNavigate();
  const { status } = useAuth();
  const moduleQuery = useModule(moduleId ?? "", {
    enabled: Boolean(moduleId) && status !== "initializing",
    isAuthenticated: status === "authenticated",
  });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5">
      <Button asChild variant="ghost" className="min-h-11 min-w-11 w-fit max-w-full gap-2 px-2">
        {moduleQuery.data?.visibility === "personal" ? (
          <Link to="/create/modules/$moduleId" params={{ moduleId: moduleQuery.data.id }}>
            <AppIcon icon="lucide:arrow-left" size={18} className="shrink-0" />
            <span className="min-w-0 truncate">Back to {moduleQuery.data.title}</span>
          </Link>
        ) : moduleQuery.data ? (
          <Link to="/modules/$moduleId" params={{ moduleId: moduleQuery.data.id }}>
            <AppIcon icon="lucide:arrow-left" size={18} className="shrink-0" />
            <span className="min-w-0 truncate">Back to {moduleQuery.data.title}</span>
          </Link>
        ) : (
          <Link to="/create">
            <AppIcon icon="lucide:arrow-left" size={18} className="shrink-0" />
            Back to Create
          </Link>
        )}
      </Button>

      <h2 className="font-display text-xl text-foreground sm:text-2xl">Choose a resource type</h2>

      <CreateResourcesPanel
        resourceOptions={CREATE_RESOURCE_OPTIONS}
        moduleContext={moduleId ? { id: moduleId, title: moduleQuery.data?.title } : null}
        onClearModuleContext={() => {
          void navigate({ to: "/create/resources", search: {}, replace: true });
        }}
        renderAvailableOption={({ option, moduleContext, className, children }) =>
          option.resourceType === "vocabulary" ? (
            <Link
              to="/create/resources/vocabulary"
              search={moduleContext ? { module: moduleContext.id } : {}}
              className={className}
            >
              {children}
            </Link>
          ) : null
        }
      />
    </div>
  );
}

export function CreateVocabularyRoute(): ReactElement {
  const { module: moduleId } = createVocabularyRouteApi.useSearch();
  return <CreateVocabularySlot key={moduleId ?? "standalone"} moduleId={moduleId} />;
}
