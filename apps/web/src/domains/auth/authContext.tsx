import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  AuthError,
  type AuthAdapter,
  type AuthStatus,
  type AuthUser,
  type SignInOptions,
} from "@/domains/auth/authAdapter";
import { configureHttpAuth } from "@/lib/http/request";

export interface AuthContextValue {
  readonly status: AuthStatus;
  readonly user: AuthUser | null;
  readonly isEmulator: boolean;
  readonly signInWithGoogle: (options?: SignInOptions) => Promise<void>;
  readonly signOut: () => Promise<void>;
  readonly lastError: AuthError | null;
  readonly clearError: () => void;
  readonly sessionExpired: boolean;
  readonly clearSessionExpired: () => void;
}

export interface AuthProviderProps {
  adapter: AuthAdapter;
  children: ReactNode;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeAuthError(error: unknown): AuthError {
  if (error instanceof AuthError) {
    return error;
  }
  if (error instanceof Error) {
    return new AuthError("unknown", error.message, { cause: error });
  }
  return new AuthError("unknown", "Authentication failed.");
}

function isUserScopedQueryKey(queryKey: readonly unknown[]): boolean {
  const root = queryKey[0];
  if (root === "users") {
    return true;
  }
  if (root === "catalog") {
    const scope = queryKey[1];
    if (scope === "modules") {
      return queryKey[2] !== "global";
    }
    return true;
  }
  return false;
}

function evictUserScopedQueries(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) => isUserScopedQueryKey(query.queryKey),
  });
}

export function AuthProvider({ adapter, children }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>("initializing");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [lastError, setLastError] = useState<AuthError | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const prevUidRef = useRef<string | null | undefined>(undefined);
  const userRef = useRef<AuthUser | null>(null);

  useEffect(() => {
    let active = true;

    const resetHttp = configureHttpAuth({
      getAccessToken: (options) => adapter.getIdToken(options),
      onUnauthorized: () => {
        if (active && userRef.current !== null) {
          setSessionExpired(true);
        }
      },
    });

    const unsubscribe = adapter.subscribe((nextUser) => {
      if (!active) {
        return;
      }
      const prevUid = prevUidRef.current;
      const nextUid = nextUser?.uid ?? null;
      prevUidRef.current = nextUid;
      userRef.current = nextUser;

      if (prevUid !== undefined) {
        if (prevUid !== null && nextUid !== null && prevUid !== nextUid) {
          queryClient.clear();
        } else if (prevUid !== nextUid) {
          // Evict user-scoped caches both on sign-out and on sign-in (so stale
          // anonymous 404s for private modules do not persist after signing in).
          evictUserScopedQueries(queryClient);
        }
      }

      if (nextUser !== null) {
        setSessionExpired(false);
        setLastError(null);
      }

      setUser(nextUser);
      setStatus(nextUser ? "authenticated" : "unauthenticated");
    });

    void adapter.consumeRedirectResult().catch((error: unknown) => {
      if (!active) {
        return;
      }
      setLastError(normalizeAuthError(error));
    });

    return () => {
      active = false;
      unsubscribe();
      resetHttp();
    };
  }, [adapter, queryClient]);

  const signInWithGoogle = useCallback(
    async (options?: SignInOptions) => {
      setLastError(null);
      try {
        await adapter.signInWithGoogle(options);
        setSessionExpired(false);
      } catch (error) {
        setLastError(normalizeAuthError(error));
      }
    },
    [adapter],
  );

  const signOut = useCallback(async () => {
    setLastError(null);
    try {
      await adapter.signOut();
      setSessionExpired(false);
    } catch (error) {
      setLastError(normalizeAuthError(error));
    }
  }, [adapter]);

  const clearError = useCallback(() => {
    setLastError(null);
  }, []);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isEmulator: Boolean(adapter.isEmulator),
      signInWithGoogle,
      signOut,
      lastError,
      clearError,
      sessionExpired,
      clearSessionExpired,
    }),
    [
      status,
      user,
      adapter.isEmulator,
      signInWithGoogle,
      signOut,
      lastError,
      clearError,
      sessionExpired,
      clearSessionExpired,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return value;
}
