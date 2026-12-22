import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Toaster, toast } from "sonner";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { MyLibraryTab } from "@/domains/catalog/components/MyLibraryTab";
import type { CatalogModule, CatalogResource, ResourceRef } from "@/domains/catalog/schemas";
import { resetHttpAuth } from "@/lib/http/request";
import { server } from "@/test/setup";

const REF_LINKED: ResourceRef = {
  id: "VOCAB-0000000000000001",
  resource_type: "vocabulary",
  title: "Taco Stand Basics",
};

const RESOURCE_LINKED: CatalogResource = {
  schema_version: "1.0",
  id: REF_LINKED.id,
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A1",
  title: REF_LINKED.title,
  resource_type: "vocabulary",
  visual_icon: "lucide:utensils",
  updated_at: "2026-12-21T16:00:00Z",
};

const RESOURCE_UNLINKED: CatalogResource = {
  schema_version: "1.0",
  id: "VOCAB-0000000000000002",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "B1",
  title: "Street Market Bargaining",
  resource_type: "vocabulary",
  visual_icon: "lucide:shopping-bag",
  updated_at: "2026-12-22T10:00:00Z",
};

const RESOURCE_UNLINKED_SONG: CatalogResource = {
  schema_version: "1.0",
  id: "SONG-0000000000000003",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: null,
  title: "Café Bolero Lyrics",
  resource_type: "song",
  visual_icon: "lucide:music",
  updated_at: "2026-12-20T09:00:00Z",
};

const MODULE_OAXACA: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-PERSONAL00000001",
  slug: "oaxaca-food",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A2",
  title: "Oaxaca Street Food",
  description: "Ordering tacos, salsas, and aguas frescas.",
  visual_icon: "lucide:utensils",
  resources: [REF_LINKED],
  updated_at: "2026-12-21T18:00:00Z",
};

const MODULE_TRANSIT: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-PERSONAL00000002",
  slug: "mexico-city-metro",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: null,
  title: "Metro & Transit",
  description: "Navigating stations and ticket kiosks.",
  visual_icon: "lucide:train-front",
  resources: [],
  updated_at: "2026-12-20T12:00:00Z",
};

const patchBodySchema = z.object({
  resource_ids: z.array(z.string()),
});

function renderMyLibraryTab() {
  const history = createMemoryHistory({ initialEntries: ["/catalog?tab=library"] });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={client}>
        <Outlet />
        <Toaster />
      </QueryClientProvider>
    ),
  });
  const catalogRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/catalog",
    component: () => <MyLibraryTab />,
  });
  const moduleRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/modules/$moduleId",
    component: () => <div>Module detail</div>,
  });
  const createModuleRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/module",
    component: () => <div>Create module page</div>,
  });
  const createResourcesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/resources",
    component: () => <div>Create resources page</div>,
  });
  const studyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/resources/$resourceId/$toolId",
    component: () => <div>Study tool page</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      catalogRoute,
      moduleRoute,
      createModuleRoute,
      createResourcesRoute,
      studyRoute,
    ]),
    history,
  });

  return {
    history,
    client,
    ...render(<RouterProvider router={router} />),
  };
}

describe("MyLibraryTab", () => {
  afterEach(() => {
    toast.dismiss();
    resetHttpAuth();
  });

  it("renders My Modules and Unlinked Resources while excluding resources already linked to a module", async () => {
    server.use(
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        expect(visibility).toBe("personal");
        return HttpResponse.json([MODULE_OAXACA, MODULE_TRANSIT]);
      }),
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        expect(visibility).toBe("personal");
        return HttpResponse.json([RESOURCE_LINKED, RESOURCE_UNLINKED, RESOURCE_UNLINKED_SONG]);
      }),
    );

    renderMyLibraryTab();

    expect(
      await screen.findByRole("link", { name: /Oaxaca Street Food/i }),
    ).toHaveAttribute("href", `/modules/${MODULE_OAXACA.id}`);
    expect(screen.getByRole("link", { name: /Metro & Transit/i })).toBeInTheDocument();

    const unlinkedSection = screen.getByRole("region", { name: "Unlinked Resources" });
    expect(await within(unlinkedSection).findByText("Street Market Bargaining")).toBeInTheDocument();
    expect(within(unlinkedSection).getByText("Café Bolero Lyrics")).toBeInTheDocument();
    expect(within(unlinkedSection).queryByText("Taco Stand Basics")).not.toBeInTheDocument();

    const flashcardsLink = within(unlinkedSection).getByRole("link", { name: "Flashcards" });
    expect(flashcardsLink).toHaveAttribute(
      "href",
      `/resources/${RESOURCE_UNLINKED.id}/flashcards?from=library`,
    );
    expect(screen.getByRole("link", { name: /New module/i })).toHaveAttribute(
      "href",
      "/create/module",
    );
  });

  it("filters both My Modules and Unlinked Resources by search and supports Clear search", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () =>
        HttpResponse.json([MODULE_OAXACA, MODULE_TRANSIT]),
      ),
      http.get("http://localhost:8000/v1/resources", () =>
        HttpResponse.json([RESOURCE_LINKED, RESOURCE_UNLINKED, RESOURCE_UNLINKED_SONG]),
      ),
    );

    renderMyLibraryTab();
    expect(await screen.findByText("Oaxaca Street Food")).toBeInTheDocument();

    const searchInput = screen.getByRole("searchbox", { name: "Search my library" });
    expect(searchInput.className).toContain("text-base");
    expect(searchInput.className).toContain("min-h-11");

    await user.type(searchInput, "market");
    expect(screen.queryByText("Oaxaca Street Food")).not.toBeInTheDocument();
    expect(screen.queryByText("Metro & Transit")).not.toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();
    expect(screen.queryByText("Café Bolero Lyrics")).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, "metro");
    expect(screen.getByText("Metro & Transit")).toBeInTheDocument();
    expect(screen.queryByText("Street Market Bargaining")).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, "nonexistent");
    expect(screen.getByText(/No items match/i)).toBeInTheDocument();
    expect(screen.getByText(/nonexistent/i)).toBeInTheDocument();

    const clearButton = screen.getByRole("button", { name: "Clear search" });
    expect(clearButton.className).toContain("min-h-11");
    await user.click(clearButton);

    expect(searchInput).toHaveValue("");
    expect(screen.getByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();
  });

  it("hides Unlinked Resources quietly when count is 0 and at least 1 personal module exists", async () => {
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([MODULE_OAXACA])),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([RESOURCE_LINKED])),
    );

    renderMyLibraryTab();

    expect(await screen.findByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Unlinked Resources" })).not.toBeInTheDocument();
    expect(screen.queryByText(/personal library is empty/i)).not.toBeInTheDocument();
  });

  it("renders the empty library card with Create module and Add resource CTAs when 0 modules and 0 resources exist", async () => {
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
    );

    renderMyLibraryTab();

    expect(
      await screen.findByRole("heading", { name: "Your personal library is empty" }),
    ).toBeInTheDocument();

    const createModuleCta = screen.getByRole("link", { name: "Create module" });
    const addResourceCta = screen.getByRole("link", { name: "Add resource" });
    expect(createModuleCta).toHaveAttribute("href", "/create/module");
    expect(addResourceCta).toHaveAttribute("href", "/create/resources");
    expect(createModuleCta.className).toContain("min-h-11");
    expect(addResourceCta.className).toContain("min-h-11");
  });

  it("opens ModulePickerSheet from Add to module, PATCHes module, removes resource from unlinked list, and toasts success", async () => {
    const user = userEvent.setup();
    const modulesState = [MODULE_OAXACA, MODULE_TRANSIT];
    let patchPayload: string[] | null = null;

    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json(modulesState)),
      http.get("http://localhost:8000/v1/resources", () =>
        HttpResponse.json([RESOURCE_LINKED, RESOURCE_UNLINKED]),
      ),
      http.patch(`http://localhost:8000/v1/modules/${MODULE_TRANSIT.id}`, async ({ request }) => {
        const parsed = patchBodySchema.parse(await request.json());
        patchPayload = parsed.resource_ids;
        const updated: CatalogModule = {
          ...MODULE_TRANSIT,
          resources: [
            {
              id: RESOURCE_UNLINKED.id,
              resource_type: RESOURCE_UNLINKED.resource_type,
              title: RESOURCE_UNLINKED.title,
            },
          ],
          updated_at: "2026-12-22T12:00:00Z",
        };
        modulesState[1] = updated;
        return HttpResponse.json(updated);
      }),
    );

    renderMyLibraryTab();

    const addButton = await screen.findByRole("button", { name: "Add to module" });
    expect(addButton.className).toContain("min-h-11");
    await user.click(addButton);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Add to module" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /Metro & Transit/i }));

    await waitFor(() => {
      expect(patchPayload).toEqual([RESOURCE_UNLINKED.id]);
    });
    expect(await screen.findByText(`Added to ${MODULE_TRANSIT.title}`)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("heading", { name: "Unlinked Resources" })).not.toBeInTheDocument();
  });

  it("links Add to module to /create/module when 0 personal modules and at least 1 standalone resource exist", async () => {
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([RESOURCE_UNLINKED])),
    );

    renderMyLibraryTab();

    expect(await screen.findByText("Street Market Bargaining")).toBeInTheDocument();
    const addToModuleLink = screen.getByRole("link", { name: "Add to module" });
    expect(addToModuleLink).toHaveAttribute("href", "/create/module");
    expect(addToModuleLink.className).toContain("min-h-11");
  });

  it("isolates module fetch 500 while showing all personal resources with explanatory note, and recovers on retry", async () => {
    const user = userEvent.setup();
    let shouldFailModules = true;

    server.use(
      http.get("http://localhost:8000/v1/modules", () => {
        if (shouldFailModules) {
          return HttpResponse.json(
            {
              title: "Server Error",
              status: 500,
              detail: "Modules unavailable.",
              error_code: "internal_error",
            },
            { status: 500 },
          );
        }
        return HttpResponse.json([MODULE_OAXACA]);
      }),
      http.get("http://localhost:8000/v1/resources", () =>
        HttpResponse.json([RESOURCE_LINKED, RESOURCE_UNLINKED]),
      ),
    );

    renderMyLibraryTab();

    expect(await screen.findByText("Modules unavailable.", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(
      screen.getByText("Showing all personal resources while modules couldn't load"),
    ).toBeInTheDocument();
    expect(screen.getByText("Taco Stand Basics")).toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to module" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add to module" })).not.toBeInTheDocument();

    shouldFailModules = false;
    const retryButton = screen.getByRole("button", { name: "Try again" });
    expect(retryButton.className).toContain("min-h-11");
    await user.click(retryButton);

    expect(await screen.findByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(
      screen.queryByText("Showing all personal resources while modules couldn't load"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Taco Stand Basics")).not.toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to module" })).toBeInTheDocument();
  });

  it("isolates resource fetch 500 while My Modules still renders, and recovers on retry", async () => {
    const user = userEvent.setup();
    let shouldFailResources = true;

    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([MODULE_OAXACA])),
      http.get("http://localhost:8000/v1/resources", () => {
        if (shouldFailResources) {
          return HttpResponse.json(
            {
              title: "Server Error",
              status: 500,
              detail: "Resources unavailable.",
              error_code: "internal_error",
            },
            { status: 500 },
          );
        }
        return HttpResponse.json([RESOURCE_LINKED, RESOURCE_UNLINKED]);
      }),
    );

    renderMyLibraryTab();

    expect(await screen.findByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(
      await screen.findByText("Resources unavailable.", {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    shouldFailResources = false;
    const retryButton = screen.getByRole("button", { name: "Try again" });
    expect(retryButton.className).toContain("min-h-11");
    await user.click(retryButton);

    expect(await screen.findByText("Street Market Bargaining")).toBeInTheDocument();
    expect(screen.queryByText("Resources unavailable.")).not.toBeInTheDocument();
  });
});
