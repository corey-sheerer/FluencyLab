import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  connectAuthEmulator,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User as FirebaseUser,
} from "firebase/auth";

import {
  AuthError,
  type AuthAdapter,
  type AuthUser,
  type GetIdTokenOptions,
  type SignInOptions,
} from "@/domains/auth/authAdapter";

export interface FirebaseAuthConfig {
  readonly apiKey: string;
  readonly authDomain: string;
  readonly projectId: string;
  readonly appId: string;
  readonly emulatorUrl?: string;
}

const emulatorConnectedAuths = new WeakSet<Auth>();

function getOrInitApp(config: FirebaseAuthConfig): FirebaseApp {
  const existing = getApps().find((app) => app.name === "[DEFAULT]");
  if (existing) {
    return existing;
  }
  return initializeApp({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    appId: config.appId,
  });
}

function toAuthUser(user: FirebaseUser | null): AuthUser | null {
  if (!user) {
    return null;
  }
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

function extractFirebaseErrorInfo(error: unknown): { code: string; message: string } | null {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return null;
  }
  const { code } = error;
  if (typeof code !== "string") {
    return null;
  }
  const message =
    "message" in error && typeof error.message === "string" ? error.message : "Authentication failed.";
  return { code, message };
}

function normalizeFirebaseError(error: unknown): AuthError {
  if (error instanceof AuthError) {
    return error;
  }
  const info = extractFirebaseErrorInfo(error);
  if (!info) {
    if (error instanceof Error) {
      return new AuthError("unknown", error.message, { cause: error });
    }
    return new AuthError("unknown", "Authentication failed.");
  }

  const { code, message } = info;
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return new AuthError("popup_closed", "Sign-in was canceled before finishing.", { cause: error });
  }
  if (code === "auth/popup-blocked") {
    return new AuthError("popup_blocked", "Sign-in popup was blocked by your browser.", { cause: error });
  }
  if (
    code === "auth/web-storage-unsupported" ||
    code === "auth/disallowed_useragent" ||
    code.includes("disallowed_useragent") ||
    message.includes("disallowed_useragent")
  ) {
    return new AuthError(
      "webview_disallowed",
      "In-app browsers cannot complete Google sign-in. Open this page in your main browser.",
      { cause: error },
    );
  }
  if (code === "auth/network-request-failed") {
    return new AuthError("network_error", "Network error while contacting Google sign-in.", {
      cause: error,
    });
  }
  if (code === "auth/unauthorized-domain") {
    return new AuthError(
      "unauthorized",
      "This domain is not authorized for Google sign-in in Firebase Auth settings.",
      { cause: error },
    );
  }
  if (
    code === "auth/user-token-expired" ||
    code === "auth/invalid-user-token" ||
    code === "auth/requires-recent-login"
  ) {
    return new AuthError("unauthorized", "Your session is no longer valid. Please sign in again.", {
      cause: error,
    });
  }
  return new AuthError("unknown", message, { cause: error });
}

export function isFirebaseAuthConfigured(config: FirebaseAuthConfig): boolean {
  return (
    config.apiKey.trim().length > 0 &&
    config.authDomain.trim().length > 0 &&
    config.projectId.trim().length > 0 &&
    config.appId.trim().length > 0
  );
}

export function createFirebaseAuthAdapter(config: FirebaseAuthConfig): AuthAdapter {
  if (!isFirebaseAuthConfigured(config)) {
    throw new AuthError(
      "not_configured",
      "Firebase Auth is not configured. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, and VITE_FIREBASE_APP_ID.",
    );
  }

  const app = getOrInitApp(config);
  const auth = getAuth(app);
  const emulatorUrl = config.emulatorUrl?.trim();
  if (emulatorUrl && !emulatorConnectedAuths.has(auth)) {
    connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true });
    emulatorConnectedAuths.add(auth);
  }

  return {
    isEmulator: Boolean(emulatorUrl),
    subscribe(callback) {
      return onAuthStateChanged(auth, (user) => {
        callback(toAuthUser(user));
      });
    },
    async getIdToken(options?: GetIdTokenOptions) {
      await auth.authStateReady();
      const current = auth.currentUser;
      if (!current) {
        return null;
      }
      try {
        return await current.getIdToken(options?.forceRefresh);
      } catch (error) {
        throw normalizeFirebaseError(error);
      }
    },
    async signInWithGoogle(options?: SignInOptions) {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      try {
        if (options?.mode === "redirect") {
          await signInWithRedirect(auth, provider);
          return;
        }
        await signInWithPopup(auth, provider);
      } catch (error) {
        throw normalizeFirebaseError(error);
      }
    },
    async consumeRedirectResult() {
      try {
        await getRedirectResult(auth);
      } catch (error) {
        throw normalizeFirebaseError(error);
      }
    },
    async signOut() {
      try {
        await signOut(auth);
      } catch (error) {
        throw normalizeFirebaseError(error);
      }
    },
  };
}
