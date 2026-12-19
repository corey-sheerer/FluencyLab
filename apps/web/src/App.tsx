import type { RouterHistory } from "@tanstack/history";
import { createBrowserHistory, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";

import { createAppRouter } from "@/app/router";
import type { AuthAdapter } from "@/domains/auth/authAdapter";
import { AuthProvider } from "@/domains/auth/authContext";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";

export interface AppProps {
  history?: RouterHistory;
  authAdapter?: AuthAdapter;
}

export function App({ history, authAdapter }: AppProps) {
  const [router] = useState(() => createAppRouter(history ?? createBrowserHistory()));
  const [fallbackAdapter] = useState(() => createMemoryAuthAdapter());

  return (
    <AuthProvider adapter={authAdapter ?? fallbackAdapter}>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
