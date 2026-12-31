import type { RouterHistory } from "@tanstack/history";
import { createRootRoute, createRoute, createRouter, redirect } from "@tanstack/react-router";

import {
  parseCatalogSearch,
  parseCreateResourcesSearch,
  parseLoginSearch,
  parseModuleId,
  parseStudySearch,
} from "@/app/routeSearchSchemas";
import { CatalogRoute, ModuleRoute } from "@/app/routes/CatalogRoutes";
import {
  CreateHubRoute,
  CreateModuleRoute,
  CreateResourcesRoute,
  CreateVocabularyRoute,
  ManageModuleRoute,
} from "@/app/routes/CreateRoutes";
import { HomeRoute } from "@/app/routes/HomeRoute";
import { LoginRoute } from "@/app/routes/LoginRoute";
import { RootLayout } from "@/app/routes/RootLayout";
import { StudyRoute } from "@/app/routes/StudyRoute";
import { resolveLegacyCreateRedirect } from "@/domains/create/createSearch";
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
  validateSearch: parseCatalogSearch,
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
  validateSearch: parseStudySearch,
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
  validateSearch: parseLoginSearch,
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

declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter;
  }
}
