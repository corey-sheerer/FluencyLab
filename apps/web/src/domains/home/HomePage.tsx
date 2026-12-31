import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { GoogleMark } from "@/components/ui/google-mark";
import { Skeleton } from "@/components/ui/skeleton";

export type HomeAuthStatus = "initializing" | "authenticated" | "unauthenticated";

export interface HomePageProps {
  authStatus?: HomeAuthStatus;
  displayName?: string | null;
  isSigningIn?: boolean;
  signInNotice?: string | null;
  signInError?: string | null;
  canRetryWithRedirect?: boolean;
  myLibrarySlot?: ReactNode;
  modulesSlot?: ReactNode;
  onSignIn?: () => void;
  onSignInWithRedirect?: () => void;
}

export function HomePage({
  authStatus = "unauthenticated",
  displayName,
  isSigningIn = false,
  signInNotice,
  signInError,
  canRetryWithRedirect = false,
  myLibrarySlot,
  modulesSlot,
  onSignIn,
  onSignInWithRedirect,
}: HomePageProps) {
  const firstName = extractFirstName(displayName);
  const isAuthenticated = authStatus === "authenticated";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-5">
      {authStatus === "initializing" ? (
        <Skeleton
          className="h-44 w-full rounded-2xl"
          role="status"
          aria-label="Loading account summary"
        />
      ) : isAuthenticated ? (
        <section aria-labelledby="home-greeting-heading" className="flex flex-col gap-1.5">
          <h2 id="home-greeting-heading" className="font-display text-2xl text-foreground">
            {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
          </h2>
          <p className="max-w-xl text-sm text-muted-foreground">
            Study history and &lsquo;Continue studying&rsquo; will appear here once progress
            tracking rolls out.
          </p>
        </section>
      ) : (
        <section
          aria-labelledby="home-welcome-heading"
          className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border"
        >
          <div className="flex flex-col gap-1.5">
            <h2 id="home-welcome-heading" className="font-display text-2xl text-foreground">
              Learn Spanish with real material
            </h2>
            <p className="max-w-xl text-sm text-muted-foreground">
              Explore modules below, or continue with Google to launch flashcards and voice
              practice.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              type="button"
              variant="outline"
              className="min-h-12 w-full gap-2.5 px-5 text-base font-medium sm:w-auto"
              disabled={isSigningIn}
              onClick={onSignIn}
            >
              {isSigningIn ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Signing in…
                </>
              ) : (
                <>
                  <GoogleMark />
                  Continue with Google
                </>
              )}
            </Button>
            <Button
              asChild
              variant="ghost"
              className="min-h-11 min-w-11 w-full text-muted-foreground sm:w-auto"
            >
              <Link to="/catalog">Browse catalog</Link>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Uses your Google account — new learners are set up automatically, with no password to
            remember.
          </p>
          {signInNotice ? (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-lg bg-muted px-3 py-2.5 text-sm text-muted-foreground"
            >
              <p>{signInNotice}</p>
              {canRetryWithRedirect && onSignInWithRedirect ? (
                <Button
                  type="button"
                  variant="default"
                  className="min-h-11 w-full sm:w-fit"
                  disabled={isSigningIn}
                  onClick={onSignInWithRedirect}
                >
                  Continue with redirect
                </Button>
              ) : null}
            </div>
          ) : null}
          {signInError ? (
            <p
              role="alert"
              className="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              {signInError}
            </p>
          ) : null}
        </section>
      )}

      {myLibrarySlot}

      {modulesSlot}
    </div>
  );
}

function extractFirstName(displayName: string | null | undefined): string | null {
  const trimmed = displayName?.trim();
  if (!trimmed) {
    return null;
  }
  const [first] = trimmed.split(/\s+/);
  return first ?? null;
}
