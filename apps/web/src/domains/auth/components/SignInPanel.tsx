import { Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GoogleMark } from "@/components/ui/google-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/domains/auth/authContext";
import { sanitizeRedirectPath } from "@/domains/auth/redirectPath";
import { useCurrentUser } from "@/domains/auth/useCurrentUser";
import { ApiRequestError } from "@/lib/http/errors";

export interface SignInBackLink {
  readonly moduleId: string;
  readonly label: string;
}

export interface SignInPanelProps {
  redirect?: string;
  contextLabel?: string | null;
  backLink?: SignInBackLink | null;
}

export function SignInPanel({ redirect, contextLabel, backLink }: SignInPanelProps) {
  const navigate = useNavigate();
  const { status, isEmulator, signInWithGoogle, signOut, lastError } = useAuth();
  const currentUser = useCurrentUser();
  const [pendingMode, setPendingMode] = useState<"popup" | "redirect" | null>(null);

  const sanitizedRedirect = sanitizeRedirectPath(redirect);
  const hasStudyContext =
    Boolean(contextLabel) ||
    sanitizedRedirect.startsWith("/resources/") ||
    sanitizedRedirect.startsWith("/modules/");

  useEffect(() => {
    if (status === "authenticated" && currentUser.isSuccess) {
      void navigate({ href: sanitizedRedirect, replace: true });
    }
  }, [status, currentUser.isSuccess, navigate, sanitizedRedirect]);

  async function handleSignIn(mode: "popup" | "redirect") {
    setPendingMode(mode);
    try {
      await signInWithGoogle({ mode });
    } finally {
      setPendingMode(null);
    }
  }

  if (status === "initializing") {
    return (
      <section
        aria-label="Loading sign-in"
        aria-busy="true"
        className="flex w-full max-w-sm flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border sm:p-7"
      >
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-11 w-full" />
      </section>
    );
  }

  if (status === "authenticated") {
    if (currentUser.isError) {
      const isForbidden = currentUser.error instanceof ApiRequestError && currentUser.error.status === 403;
      return (
        <section
          aria-labelledby="signin-recovery-heading"
          className="flex w-full max-w-sm flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border sm:p-7"
        >
          <div className="flex flex-col gap-1.5">
            <h2 id="signin-recovery-heading" className="font-display text-2xl text-foreground">
              {isForbidden ? "Account unavailable" : "Could not finish signing in"}
            </h2>
            <p role="alert" className="text-sm text-destructive">
              {profileErrorMessage(currentUser.error)}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={currentUser.isFetching}
              onClick={() => {
                void currentUser.refetch();
              }}
            >
              Try again
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              onClick={() => {
                void signOut();
              }}
            >
              Sign out
            </Button>
          </div>
        </section>
      );
    }

    return (
      <section
        aria-live="polite"
        className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl bg-card p-5 text-center ring-1 ring-border sm:p-7"
      >
        <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">Signing in…</p>
        <p className="text-xs text-muted-foreground">Setting up your learner session.</p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="signin-heading"
      className="flex w-full max-w-sm flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-border sm:p-7"
    >
      <div className="flex flex-col gap-2">
        {isEmulator ? (
          <Badge variant="secondary" className="w-fit">
            Local Auth Emulator
          </Badge>
        ) : null}
        <h2 id="signin-heading" className="font-display text-2xl text-foreground">
          {hasStudyContext ? "Sign in to study" : "Welcome to FluencyLab"}
        </h2>
        {contextLabel ? <p className="text-sm font-medium text-primary">{contextLabel}</p> : null}
        <p className="text-sm text-muted-foreground">
          Practice with flashcards and voice recognition. Progress tracking and personal resources are coming next.
        </p>
      </div>

      <div className="flex flex-col gap-2.5">
        <Button
          type="button"
          variant="outline"
          className="min-h-12 w-full gap-2.5 text-base font-medium"
          disabled={pendingMode !== null}
          onClick={() => {
            void handleSignIn("popup");
          }}
        >
          {pendingMode !== null ? (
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
        <p className="text-xs text-muted-foreground">
          Uses your Google account — new learners are set up automatically, with no password to remember.
        </p>
      </div>

      {lastError ? <AuthErrorNotice error={lastError} disabled={pendingMode !== null} onRedirectSignIn={() => void handleSignIn("redirect")} /> : null}

      <div className="border-t border-border pt-3">
        {backLink ? (
          <Button asChild variant="ghost" className="min-h-11 min-w-11 w-full text-muted-foreground">
            <Link to="/modules/$moduleId" params={{ moduleId: backLink.moduleId }}>
              {backLink.label}
            </Link>
          </Button>
        ) : (
          <Button asChild variant="ghost" className="min-h-11 min-w-11 w-full text-muted-foreground">
            <Link to="/catalog">Browse modules without signing in</Link>
          </Button>
        )}
      </div>
    </section>
  );
}

interface AuthErrorNoticeProps {
  error: NonNullable<ReturnType<typeof useAuth>["lastError"]>;
  disabled: boolean;
  onRedirectSignIn: () => void;
}

function AuthErrorNotice({ error, disabled, onRedirectSignIn }: AuthErrorNoticeProps) {
  if (error.code === "popup_closed") {
    return (
      <p role="status" className="rounded-lg bg-muted px-3 py-2.5 text-sm text-muted-foreground">
        Sign-in was cancelled. Try again when you&apos;re ready.
      </p>
    );
  }

  if (error.code === "popup_blocked") {
    return (
      <div role="status" className="flex flex-col gap-2.5 rounded-lg bg-muted px-3 py-3 text-sm text-foreground">
        <p>Your browser blocked the sign-in popup.</p>
        <Button type="button" className="min-h-11 w-full" disabled={disabled} onClick={onRedirectSignIn}>
          Continue with redirect
        </Button>
      </div>
    );
  }

  if (error.code === "webview_disallowed") {
    return (
      <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
        Google sign-in isn&apos;t supported inside in-app browsers. Open FluencyLab in Safari or Chrome to continue.
      </p>
    );
  }

  return (
    <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
      {error.message}
    </p>
  );
}

function profileErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.detail) {
      return error.detail;
    }
    if (error.status === 403) {
      return "Your account is currently disabled and cannot sign in.";
    }
  }
  return "We could not verify your account right now. Please try again.";
}
