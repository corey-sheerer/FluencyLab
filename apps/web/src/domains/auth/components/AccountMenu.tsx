import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { AppIcon } from "@/components/ui/AppIcon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/domains/auth/authContext";
import { buildLoginRedirectTarget } from "@/domains/auth/redirectPath";
import { useCurrentUser } from "@/domains/auth/useCurrentUser";

export function AccountMenu() {
  const navigate = useNavigate();
  const location = useRouterState({ select: (state) => state.location });
  const { status, user, signOut } = useAuth();
  const currentUser = useCurrentUser();
  const [signingOut, setSigningOut] = useState(false);

  if (status === "initializing") {
    return <Skeleton className="size-11 rounded-full" role="status" aria-label="Loading account" />;
  }

  if (status === "unauthenticated") {
    const redirectTarget = buildLoginRedirectTarget(location.pathname, location.searchStr);
    return (
      <Button asChild variant="ghost" className="min-h-11 min-w-11 gap-2 px-2.5 sm:px-3">
        <Link
          to="/login"
          search={redirectTarget !== "/" ? { redirect: redirectTarget } : undefined}
          aria-label="Sign in"
        >
          <AppIcon icon="lucide:log-in" />
          <span className="hidden sm:inline">Sign in</span>
        </Link>
      </Button>
    );
  }

  const rawDisplayName = currentUser.data?.display_name ?? user?.displayName ?? null;
  const displayName = rawDisplayName?.trim() || "FluencyLab learner";
  const email = currentUser.data?.email ?? user?.email ?? null;
  const avatarUrl = currentUser.data?.avatar_url ?? user?.photoURL ?? null;
  const initials = initialsFromName(rawDisplayName);

  async function handleSignOut() {
    const wasOnResourceRoute = location.pathname.startsWith("/resources/");
    const moduleId = new URLSearchParams(location.searchStr).get("module");

    setSigningOut(true);
    try {
      await signOut();
      toast("Signed out.");
      if (wasOnResourceRoute) {
        if (moduleId) {
          await navigate({ to: "/modules/$moduleId", params: { moduleId }, replace: true });
        } else {
          await navigate({ to: "/catalog", replace: true });
        }
      }
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="min-h-11 min-w-11 rounded-full"
          aria-label="Account menu"
        >
          <Avatar className="size-8">
            {avatarUrl ? <AvatarImage src={avatarUrl} alt="" referrerPolicy="no-referrer" /> : null}
            <AvatarFallback>{initials ?? <AppIcon icon="lucide:user" size={16} />}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <div className="flex items-center gap-3 px-2.5 py-2">
          <Avatar className="size-9 shrink-0">
            {avatarUrl ? <AvatarImage src={avatarUrl} alt="" referrerPolicy="no-referrer" /> : null}
            <AvatarFallback>{initials ?? <AppIcon icon="lucide:user" size={16} />}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium text-foreground">{displayName}</span>
            {email ? <span className="truncate text-xs text-muted-foreground">{email}</span> : null}
            <span className="text-xs text-muted-foreground">Google account</span>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="min-h-11 cursor-pointer gap-2"
          disabled={signingOut}
          onSelect={() => {
            void handleSignOut();
          }}
        >
          <AppIcon icon="lucide:log-out" size={16} />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function initialsFromName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  if (!trimmed) {
    return null;
  }
  const [first, ...rest] = trimmed.split(/\s+/).filter(Boolean);
  if (!first) {
    return null;
  }
  const last = rest[rest.length - 1];
  if (!last) {
    return first.slice(0, 2).toUpperCase();
  }
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}
