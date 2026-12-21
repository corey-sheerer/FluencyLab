import type { RouterHistory } from "@tanstack/history";
import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";

import { CreateRoute, HomeRoute, LoginRoute, ModuleRoute, RootLayout, StudyRoute } from "@/app/routeViews";
import { CatalogPage } from "@/domains/catalog/components/CatalogPage";
import { parseCreateSearch } from "@/domains/create/createSearch";
import { ServicesPage } from "@/domains/parsing/components/ServicesPage";

const rootRoute = createRootRoute({
  component: RootLayout,
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomeRoute,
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

const createHubRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/create",
  validateSearch: parseCreateSearch,
  component: CreateRoute,
});

const servicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/services",
  component: ServicesPage,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === "string" ? { redirect: search.redirect } : {},
  component: LoginRoute,
});

const routeTree = rootRoute.addChildren([
  homeRoute,
  catalogRoute,
  moduleRoute,
  studyRoute,
  createHubRoute,
  servicesRoute,
  loginRoute,
]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    ...(history ? { history } : {}),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
