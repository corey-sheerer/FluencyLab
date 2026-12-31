import { Link, Outlet, useNavigate, useParams, useRouterState, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { CreateLibrarySlot } from "@/app/CreateLibrarySlot";
import { CreateModuleSlot } from "@/app/CreateModuleSlot";
import { CREATE_RESOURCE_OPTIONS } from "@/app/createResourceOptions";
import { CreateVocabularySlot } from "@/app/CreateVocabularySlot";
import { HomeMyLibrarySlot } from "@/app/HomeMyLibrarySlot";
import { ManageModuleScreen } from "@/app/ManageModuleRoute";
import { ModuleRouteView } from "@/app/ModuleRouteView";
import { studyTools } from "@/app/studyTools";
import { studySensesFromVocabulary, studySubtopicsFromVocabulary } from "@/app/toStudySenses";
import { QueryLoadState } from "@/components/feedback/QueryLoadState";
import { AppShell, type AppView } from "@/components/layout/AppShell";
import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/domains/auth/authContext";
import { AccountMenu } from "@/domains/auth/components/AccountMenu";
import { LoginPage } from "@/domains/auth/components/LoginPage";
import type { SignInBackLink } from "@/domains/auth/components/SignInPanel";
import { buildLoginRedirectTarget, sanitizeRedirectPath } from "@/domains/auth/redirectPath";
import { useCurrentUser } from "@/domains/auth/useCurrentUser";
import { CatalogPage } from "@/domains/catalog/components/CatalogPage";
import { MyLibraryTab } from "@/domains/catalog/components/MyLibraryTab";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { useModule } from "@/domains/catalog/useModule";
import { useGlobalModules } from "@/domains/catalog/useModules";
import { useVocabularyResource } from "@/domains/catalog/useVocabularyResource";
import { CreatePage } from "@/domains/create/components/CreatePage";
import { CreateResourcesPanel } from "@/domains/create/components/CreateResourcesPanel";
import { parseModuleId } from "@/domains/create/createSearch";
import { HomePage } from "@/domains/home/HomePage";
import { ApiRequestError, getApiErrorMessage } from "@/lib/http/errors";

export function RootLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { status, sessionExpired, clearSessionExpired } = useAuth();
  const modules = useGlobalModules();
  const isManageModulePath = pathname.startsWith("/create/modules/");
  const activeModuleId =
    isManageModulePath && status !== "authenticated" ? "" : extractModuleIdFromPath(pathname);
  const activeModule = useModule(activeModuleId, {
    enabled: isManageModulePath ? status === "authenticated" : status !== "initializing",
    isAuthenticated: status === "authenticated",
  });
  const view = shellView(pathname);
  const headerTitle = headerFor(pathname, modules.data, activeModule.data ?? null);

  useEffect(() => {
    if (!sessionExpired) {
      return;
    }
    toast("Your session expired. Sign in again to continue.");
    clearSessionExpired();
  }, [sessionExpired, clearSessionExpired]);

  return (
    <AppShell view={view} headerTitle={headerTitle} accountSlot={<AccountMenu />}>
      <Outlet />
    </AppShell>
  );
}

export function HomeRoute() {
  const { status, user, signInWithGoogle, lastError } = useAuth();
  const currentUser = useCurrentUser();
  const [isSigningIn, setIsSigningIn] = useState(false);

  const displayName = currentUser.data?.display_name ?? user?.displayName ?? null;

  async function handleSignIn(mode: "popup" | "redirect") {
    setIsSigningIn(true);
    try {
      await signInWithGoogle({ mode });
    } finally {
      setIsSigningIn(false);
    }
  }

  let signInNotice: string | null = null;
  let signInError: string | null = null;
  let canRetryWithRedirect = false;

  if (status === "unauthenticated" && lastError) {
    if (lastError.code === "popup_closed") {
      signInNotice = "Sign-in was cancelled. Try again when you're ready.";
    } else if (lastError.code === "popup_blocked") {
      signInNotice = "Your browser blocked the sign-in popup.";
      canRetryWithRedirect = true;
    } else if (lastError.code === "webview_disallowed") {
      signInError = "Google sign-in isn't supported inside in-app browsers. Open FluencyLab in Safari or Chrome to continue.";
    } else {
      signInError = lastError.message;
    }
  }

  return (
    <HomePage
      authStatus={status}
      displayName={displayName}
      isSigningIn={isSigningIn}
      signInNotice={signInNotice}
      signInError={signInError}
      canRetryWithRedirect={canRetryWithRedirect}
      myLibrarySlot={<HomeMyLibrarySlot />}
      onSignIn={() => {
        void handleSignIn("popup");
      }}
      onSignInWithRedirect={() => {
        void handleSignIn("redirect");
      }}
    />
  );
}

export function LoginRoute() {
  const rawSearch = useSearch({ strict: false });
  const redirect = readStringSearch(rawSearch, "redirect");
  const modulesQuery = useGlobalModules();
  const { contextLabel, backLink } = useMemo(
    () => resolveLoginContext(redirect, modulesQuery.data),
    [redirect, modulesQuery.data],
  );

  return <LoginPage redirect={redirect} contextLabel={contextLabel} backLink={backLink} />;
}

export function CatalogRoute() {
  const { status } = useAuth();
  const rawSearch = useSearch({ strict: false });
  const navigate = useNavigate();
  const isAuthenticated = status === "authenticated";
  const tabParam = readStringSearch(rawSearch, "tab");
  const activeTab: "catalog" | "library" =
    isAuthenticated && tabParam === "library" ? "library" : "catalog";

  return (
    <CatalogPage
      showTabs={isAuthenticated}
      activeTab={activeTab}
      onTabChange={(nextTab) => {
        if (nextTab === "library") {
          void navigate({ to: "/catalog", search: { tab: "library" } });
          return;
        }
        void navigate({ to: "/catalog", search: {} });
      }}
      myLibrarySlot={
        isAuthenticated && activeTab === "library" ? <MyLibraryTab /> : undefined
      }
    />
  );
}

export function ModuleRoute() {
  const { moduleId } = useParams({ strict: false });
  const location = useRouterState({ select: (state) => state.location });
  const { status } = useAuth();
  const moduleQuery = useModule(moduleId ?? "", {
    enabled: status !== "initializing",
    isAuthenticated: status === "authenticated",
  });

  if (status === "initializing" || (moduleQuery.isPending && !moduleQuery.data)) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <QueryLoadState
          loadingLabel="Loading modules"
          errorFallback="Modules could not be loaded."
          query={
            status === "initializing"
              ? {
                  isPending: true,
                  isError: false,
                  error: null,
                  refetch: moduleQuery.refetch,
                }
              : moduleQuery
          }
        />
      </div>
    );
  }

  if (moduleQuery.isError) {
    const isNotFound =
      moduleQuery.error instanceof ApiRequestError && moduleQuery.error.status === 404;

    if (isNotFound) {
      return (
        <ModuleNotFoundFallback
          showSignIn={status === "unauthenticated"}
          redirectTarget={buildLoginRedirectTarget(location.pathname, location.searchStr)}
        />
      );
    }

    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        <QueryLoadState
          query={moduleQuery}
          loadingLabel="Loading modules"
          errorFallback="Modules could not be loaded."
        />
      </div>
    );
  }

  const module = moduleQuery.data;
  if (!module) {
    return <ModuleNotFoundFallback showSignIn={false} redirectTarget="/" />;
  }

  return (
    <ModuleRouteView
      key={module.id}
      module={module}
      isAuthenticated={status === "authenticated"}
    />
  );
}

export function StudyRoute() {
  const { resourceId, toolId } = useParams({ strict: false });
  const rawSearch = useSearch({ strict: false });
  const moduleId = readStringSearch(rawSearch, "module");
  const from = readStringSearch(rawSearch, "from");
  const navigate = useNavigate();
  const location = useRouterState({ select: (state) => state.location });
  const { status } = useAuth();
  const tool = toolId ? studyTools[toolId] : undefined;
  const shouldLoadResource = Boolean(tool) && status === "authenticated";
  const resourceQuery = useVocabularyResource(resourceId ?? "", { enabled: shouldLoadResource });

  useEffect(() => {
    if (!tool || status !== "unauthenticated" || !location.pathname.startsWith("/resources/")) {
      return;
    }
    const redirect = buildLoginRedirectTarget(location.pathname, location.searchStr);
    void navigate({
      to: "/login",
      search: redirect !== "/" ? { redirect } : undefined,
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

export function CreateHubRoute() {
  const { status } = useAuth();
  return (
    <CreatePage
      isSignedOut={status === "unauthenticated"}
      librarySlot={<CreateLibrarySlot />}
    />
  );
}

export function CreateModuleRoute() {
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

export function ManageModuleRoute() {
  const { moduleId } = useParams({ strict: false });
  return <ManageModuleScreen moduleId={moduleId ?? ""} />;
}

export function CreateResourcesRoute() {
  const rawSearch = useSearch({ strict: false });
  const moduleId = parseModuleId(readStringSearch(rawSearch, "module"));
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

export function CreateVocabularyRoute() {
  const rawSearch = useSearch({ strict: false });
  const moduleId = parseModuleId(readStringSearch(rawSearch, "module"));
  return <CreateVocabularySlot key={moduleId ?? "standalone"} moduleId={moduleId} />;
}

interface ModuleNotFoundFallbackProps {
  showSignIn: boolean;
  redirectTarget: string;
}

function ModuleNotFoundFallback({ showSignIn, redirectTarget }: ModuleNotFoundFallbackProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
      <Card className="w-full max-w-lg bg-card">
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-foreground">
            {showSignIn
              ? "This module isn't available. If it's a personal module, sign in to view it."
              : "This module isn't available."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {showSignIn ? (
              <Button asChild className="min-h-11 min-w-11 px-4">
                <Link
                  to="/login"
                  search={redirectTarget !== "/" ? { redirect: redirectTarget } : undefined}
                >
                  Sign in
                </Link>
              </Button>
            ) : null}
            <Button
              asChild
              variant={showSignIn ? "ghost" : "outline"}
              className="min-h-11 min-w-11 px-4"
            >
              <Link to="/catalog">Back to catalog</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function extractModuleIdFromPath(pathname: string): string {
  const segments = pathname.split("/");
  let rawId = "";
  if (segments[1] === "modules" && segments[2]) {
    rawId = segments[2];
  } else if (segments[1] === "create" && segments[2] === "modules" && segments[3]) {
    rawId = segments[3];
  }
  if (!rawId) {
    return "";
  }
  try {
    return decodeURIComponent(rawId);
  } catch {
    return rawId;
  }
}

function shellView(pathname: string): AppView {
  if (pathname.startsWith("/services")) {
    return "services";
  }
  if (pathname === "/create" || pathname.startsWith("/create/")) {
    return "create";
  }
  if (pathname.startsWith("/catalog") || pathname.startsWith("/modules/") || pathname.startsWith("/resources/")) {
    return "catalog";
  }
  return "home";
}

function headerFor(
  pathname: string,
  modules: ReturnType<typeof useGlobalModules>["data"],
  activeModule: CatalogModule | null = null,
): string | null {
  if (pathname.startsWith("/login")) {
    return "Sign in";
  }
  if (pathname === "/create/module") {
    return "New module";
  }
  if (pathname.startsWith("/create/modules/")) {
    return activeModule?.visibility === "personal" ? activeModule.title : "Manage module";
  }
  if (pathname === "/create/resources") {
    return "New resource";
  }
  if (pathname === "/create/resources/vocabulary") {
    return "New vocabulary";
  }
  if (pathname === "/create") {
    return "Create";
  }
  if (pathname.startsWith("/modules/")) {
    const moduleId = extractModuleIdFromPath(pathname);
    return (
      activeModule?.title ??
      modules?.find((module) => module.id === moduleId)?.title ??
      null
    );
  }
  if (pathname.startsWith("/resources/")) {
    const toolId = pathname.split("/")[3] ?? "";
    return studyTools[toolId]?.title ?? "Study";
  }
  return null;
}

function resolveLoginContext(
  redirect: string | undefined,
  modules: ReturnType<typeof useGlobalModules>["data"],
): { contextLabel: string | null; backLink: SignInBackLink | null } {
  const sanitized = sanitizeRedirectPath(redirect);
  if (sanitized === "/") {
    return { contextLabel: null, backLink: null };
  }

  const parsed = new URL(sanitized, "https://app.invalid");
  if (parsed.pathname.startsWith("/resources/")) {
    const toolId = parsed.pathname.split("/")[3] ?? "";
    const toolTitle = toolId ? studyTools[toolId]?.title : undefined;
    const moduleId = parsed.searchParams.get("module") ?? "";
    const module = moduleId ? modules?.find((item) => item.id === moduleId) : undefined;
    const parts = [toolTitle, module?.title].filter((part): part is string => Boolean(part));
    return {
      contextLabel: parts.length > 0 ? parts.join(" · ") : null,
      backLink: module ? { moduleId: module.id, label: `Back to ${module.title}` } : null,
    };
  }

  if (parsed.pathname.startsWith("/modules/")) {
    const moduleId = parsed.pathname.split("/")[2] ?? "";
    const module = moduleId ? modules?.find((item) => item.id === moduleId) : undefined;
    return {
      contextLabel: module?.title ?? null,
      backLink: module ? { moduleId: module.id, label: `Back to ${module.title}` } : null,
    };
  }

  return { contextLabel: null, backLink: null };
}

function readStringSearch(search: unknown, key: string): string | undefined {
  if (typeof search !== "object" || search === null || !(key in search)) {
    return undefined;
  }
  const value = Object.getOwnPropertyDescriptor(search, key)?.value;
  return typeof value === "string" ? value : undefined;
}
