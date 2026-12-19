import {
  AuthError,
  type AuthAdapter,
  type AuthUser,
  type GetIdTokenOptions,
  type SignInOptions,
} from "@/domains/auth/authAdapter";

export interface MemoryAuthAdapterOptions {
  initialState?: "initializing" | AuthUser | null;
  initialToken?: string | null;
  refreshedToken?: string | null;
  isEmulator?: boolean;
  signInUser?: AuthUser;
  signInError?: AuthError | null;
  redirectResultError?: AuthError | null;
  signOutError?: AuthError | null;
}

export interface MemoryAuthAdapter extends AuthAdapter {
  emitAuthState(user: AuthUser | null): void;
  setTokens(tokens: { current?: string | null; refreshed?: string | null }): void;
  setSignInUser(user: AuthUser): void;
  setSignInError(error: AuthError | null): void;
  setRedirectResultError(error: AuthError | null): void;
  getLastSignInMode(): "popup" | "redirect" | null;
  getTokenCallCount(): number;
  getForceRefreshCallCount(): number;
}

const DEFAULT_TEST_USER: AuthUser = {
  uid: "user-123",
  email: "learner@example.com",
  displayName: "Learner",
  photoURL: null,
};

export function createMemoryAuthAdapter(
  options: MemoryAuthAdapterOptions = {},
): MemoryAuthAdapter {
  let initialized = options.initialState !== "initializing";
  let currentUser: AuthUser | null =
    options.initialState === "initializing" ? null : (options.initialState ?? null);
  let currentToken: string | null =
    options.initialToken !== undefined
      ? options.initialToken
      : currentUser
        ? "memory-id-token"
        : null;
  let refreshedToken: string | null | undefined = options.refreshedToken;
  let signInUser: AuthUser = options.signInUser ?? DEFAULT_TEST_USER;
  let signInError: AuthError | null = options.signInError ?? null;
  let redirectResultError: AuthError | null = options.redirectResultError ?? null;
  const signOutError: AuthError | null = options.signOutError ?? null;
  let lastSignInMode: "popup" | "redirect" | null = null;
  let tokenCallCount = 0;
  let forceRefreshCallCount = 0;

  const subscribers = new Set<(user: AuthUser | null) => void>();

  function notifyAll(user: AuthUser | null) {
    for (const subscriber of subscribers) {
      subscriber(user);
    }
  }

  return {
    isEmulator: options.isEmulator ?? false,
    subscribe(callback) {
      subscribers.add(callback);
      if (initialized) {
        callback(currentUser);
      }
      return () => {
        subscribers.delete(callback);
      };
    },
    async getIdToken(tokenOptions?: GetIdTokenOptions) {
      tokenCallCount += 1;
      if (!initialized || !currentUser) {
        return null;
      }
      if (tokenOptions?.forceRefresh) {
        forceRefreshCallCount += 1;
        if (refreshedToken !== undefined) {
          currentToken = refreshedToken;
        }
      }
      return currentToken;
    },
    async signInWithGoogle(signInOptions?: SignInOptions) {
      lastSignInMode = signInOptions?.mode ?? "popup";
      if (signInError) {
        throw signInError;
      }
      initialized = true;
      currentUser = signInUser;
      if (currentToken === null) {
        currentToken = "memory-id-token";
      }
      notifyAll(currentUser);
    },
    async consumeRedirectResult() {
      if (redirectResultError) {
        throw redirectResultError;
      }
    },
    async signOut() {
      if (signOutError) {
        throw signOutError;
      }
      initialized = true;
      currentUser = null;
      currentToken = null;
      notifyAll(null);
    },
    emitAuthState(user) {
      initialized = true;
      currentUser = user;
      if (user && currentToken === null) {
        currentToken = "memory-id-token";
      } else if (!user) {
        currentToken = null;
      }
      notifyAll(user);
    },
    setTokens(tokens) {
      if (tokens.current !== undefined) {
        currentToken = tokens.current;
      }
      if (tokens.refreshed !== undefined) {
        refreshedToken = tokens.refreshed;
      }
    },
    setSignInUser(user) {
      signInUser = user;
    },
    setSignInError(error) {
      signInError = error;
    },
    setRedirectResultError(error) {
      redirectResultError = error;
    },
    getLastSignInMode() {
      return lastSignInMode;
    },
    getTokenCallCount() {
      return tokenCallCount;
    },
    getForceRefreshCallCount() {
      return forceRefreshCallCount;
    },
  };
}
