import { Link } from "@tanstack/react-router";
import { type ReactElement, useMemo, useState } from "react";

import { HomeMyLibrarySlot } from "@/app/HomeMyLibrarySlot";
import { QueryLoadState } from "@/components/feedback/QueryLoadState";
import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import { useAuth } from "@/domains/auth/authContext";
import { useCurrentUser } from "@/domains/auth/useCurrentUser";
import { resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { useGlobalModules } from "@/domains/catalog/useModules";
import { HomePage } from "@/domains/home/HomePage";

export function HomeRoute(): ReactElement {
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
      signInError =
        "Google sign-in isn't supported inside in-app browsers. Open FluencyLab in Safari or Chrome to continue.";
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
      modulesSlot={<HomeModulesSlot isAuthenticated={status === "authenticated"} />}
      onSignIn={() => {
        void handleSignIn("popup");
      }}
      onSignInWithRedirect={() => {
        void handleSignIn("redirect");
      }}
    />
  );
}

interface HomeModulesSlotProps {
  isAuthenticated: boolean;
}

function HomeModulesSlot({ isAuthenticated }: HomeModulesSlotProps): ReactElement {
  const modulesQuery = useGlobalModules();
  const modules = modulesQuery.data;
  const visibleModules = useMemo(() => orderedModules(modules ?? []), [modules]);

  return (
    <section aria-labelledby="modules-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="modules-heading" className="font-display text-xl text-foreground">
          {isAuthenticated ? "Modules" : "Explore modules"}
        </h2>
        {isAuthenticated ? (
          <Button
            asChild
            variant="ghost"
            className="min-h-11 min-w-11 px-3 text-sm text-muted-foreground"
          >
            <Link to="/catalog">View all</Link>
          </Button>
        ) : null}
      </div>
      <QueryLoadState
        query={modulesQuery}
        loadingLabel="Loading modules"
        errorFallback="Modules could not be loaded."
      />
      {modulesQuery.isSuccess && visibleModules.length === 0 ? (
        <p className="text-sm text-muted-foreground">No modules are available yet.</p>
      ) : null}
      {visibleModules.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {visibleModules.map((module) => (
            <li key={module.id}>
              <Link
                to="/modules/$moduleId"
                params={{ moduleId: module.id }}
                className="flex min-h-11 items-center gap-3 rounded-xl bg-card px-3 py-2.5 ring-1 ring-foreground/10 transition-colors hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <AppIcon icon={resolvePermissiveIcon(module.visual_icon)} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">{module.title}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {moduleSummary(module)}
                  </span>
                </span>
                {module.cefr_level ? <Badge>{module.cefr_level}</Badge> : null}
                <AppIcon icon="lucide:chevron-right" size={16} className="text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function orderedModules(modules: readonly CatalogModule[]): CatalogModule[] {
  return [...modules]
    .sort((left, right) => right.updated_at.localeCompare(left.updated_at))
    .slice(0, 6);
}

function moduleSummary(module: CatalogModule): string {
  const count = module.resources.length;
  if (count === 0) {
    return "No resources yet";
  }
  const countLabel = count === 1 ? "1 resource" : `${count} resources`;
  const types = Array.from(
    new Set(module.resources.map((resource) => resourceTypeLabel(resource.resource_type))),
  );
  return `${countLabel} · ${types.join(", ")}`;
}
