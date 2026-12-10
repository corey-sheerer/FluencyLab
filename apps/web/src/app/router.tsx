import type { RouterHistory } from "@tanstack/history";
import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";

import { ModuleRoute, RootLayout, StudyRoute } from "@/app/routeViews";
import { CatalogPage } from "@/domains/catalog/components/CatalogPage";
import { HomePage } from "@/domains/home/HomePage";
import { ServicesPage } from "@/domains/parsing/components/ServicesPage";

const rootRoute = createRootRoute({
  component: RootLayout,
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomePage,
});

const catalogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/catalog",
  component: CatalogPage,
});

const moduleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/modules/$moduleId",
  component: ModuleRoute,
});

const studyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/resources/$resourceId/$toolId",
  validateSearch: (search: Record<string, unknown>): { module: string } => ({
    module: typeof search.module === "string" ? search.module : "",
  }),
  component: StudyRoute,
});

const servicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/services",
  component: ServicesPage,
});

const routeTree = rootRoute.addChildren([homeRoute, catalogRoute, moduleRoute, studyRoute, servicesRoute]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    ...(history ? { history } : {}),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
