import type { RouterHistory } from "@tanstack/history";
import { createRootRoute, createRoute, createRouter, redirect } from "@tanstack/react-router";

import {
  CatalogRoute,
  CreateHubRoute,
  CreateModuleRoute,
  CreateResourcesRoute,
  CreateVocabularyRoute,
  HomeRoute,
  LoginRoute,
  ManageModuleRoute,
  ModuleRoute,
  RootLayout,
  StudyRoute,
} from "@/app/routeViews";
import {
  parseCreateResourcesSearch,
  parseModuleId,
  resolveLegacyCreateRedirect,
} from "@/domains/create/createSearch";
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
  validateSearch: (search: Record<string, unknown>): { tab?: "library" } =>
    search.tab === "library" ? { tab: "library" } : {},
  component: CatalogRoute,
});

const moduleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/modules/$moduleId",
  component: ModuleRoute,
});

const studyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/resources/$resourceId/$toolId",
  validateSearch: (search: Record<string, unknown>): { module?: string; from?: "library" } => ({
    ...(typeof search.module === "string" && search.module.length > 0
      ? { module: search.module }
      : {}),
    ...(search.from === "library" ? { from: "library" } : {}),
  }),
  component: StudyRoute,
});

const createHubRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/create",
  beforeLoad: ({ location }) => {
    const target = resolveLegacyCreateRedirect(location.searchStr);
    if (!target) {
      return;
    }
    if (target.to === "/create/resources") {
      throw redirect({
        to: "/create/resources",
        search: target.module !== undefined ? { module: target.module } : {},
        replace: true,
      });
    }
    throw redirect({
      to: target.to,
      search: {},
      replace: true,
    });
  },
  component: CreateHubRoute,
});

const createModuleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/create/module",
  component: CreateModuleRoute,
});

const manageModuleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/create/modules/$moduleId",
  component: ManageModuleRoute,
});

const createResourcesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/create/resources",
  validateSearch: parseCreateResourcesSearch,
  beforeLoad: ({ location }) => {
    const params = new URLSearchParams(location.searchStr);
    if (params.has("module") && !parseModuleId(params.get("module"))) {
      throw redirect({ to: "/create/resources", search: {}, replace: true });
    }
  },
  component: CreateResourcesRoute,
});

const createVocabularyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/create/resources/vocabulary",
  validateSearch: parseCreateResourcesSearch,
  beforeLoad: ({ location }) => {
    const params = new URLSearchParams(location.searchStr);
    if (params.has("module") && !parseModuleId(params.get("module"))) {
      throw redirect({ to: "/create/resources/vocabulary", search: {}, replace: true });
    }
  },
  component: CreateVocabularyRoute,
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
  createModuleRoute,
  manageModuleRoute,
  createResourcesRoute,
  createVocabularyRoute,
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
