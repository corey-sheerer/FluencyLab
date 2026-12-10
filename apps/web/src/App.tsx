import type { RouterHistory } from "@tanstack/history";
import { createBrowserHistory, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";

import { createAppRouter } from "@/app/router";

export function App({ history }: { history?: RouterHistory }) {
  const [router] = useState(() => createAppRouter(history ?? createBrowserHistory()));
  return <RouterProvider router={router} />;
}
