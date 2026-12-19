import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "@/App";
import { ErrorBoundary } from "@/components/feedback/ErrorBoundary";
import { env } from "@/config/env";
import { AuthError, type AuthAdapter } from "@/domains/auth/authAdapter";
import { createFirebaseAuthAdapter, isFirebaseAuthConfigured } from "@/domains/auth/firebaseAuthAdapter";
import "@/index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element #root was not found.");
}

void env.VITE_API_BASE_URL;

function createRuntimeAuthAdapter(): AuthAdapter {
  const firebaseConfig = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    emulatorUrl: env.VITE_FIREBASE_AUTH_EMULATOR_URL,
  };

  if (isFirebaseAuthConfigured(firebaseConfig)) {
    return createFirebaseAuthAdapter(firebaseConfig);
  }

  return {
    isEmulator: false,
    subscribe(callback) {
      callback(null);
      return () => {};
    },
    async getIdToken() {
      return null;
    },
    async signInWithGoogle() {
      throw new AuthError(
        "not_configured",
        "Firebase Auth is not configured. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, and VITE_FIREBASE_APP_ID.",
      );
    },
    async consumeRedirectResult() {},
    async signOut() {},
  };
}

const authAdapter = createRuntimeAuthAdapter();

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App authAdapter={authAdapter} />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
