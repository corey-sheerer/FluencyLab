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

import { CreateLibrarySection } from "@/domains/catalog/components/CreateLibrarySection";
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

function renderCreateLibrarySection() {
  const history = createMemoryHistory({ initialEntries: ["/create"] });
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
  const createRouteObj = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create",
    component: () => <CreateLibrarySection />,
  });
  const createModuleRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/module",
    component: () => <div>Create module page</div>,
  });
  const manageModuleRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/modules/$moduleId",
    component: () => <div>Manage module page</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([createRouteObj, createModuleRoute, manageModuleRoute]),
    history,
  });

  return {
    history,
    client,
    ...render(<RouterProvider router={router} />),
  };
}

describe("CreateLibrarySection", () => {
  afterEach(() => {
    toast.dismiss();
    resetHttpAuth();
  });

  it("renders personal modules linking to /create/modules/$moduleId and unlinked resources with Add to module ONLY (no Flashcards study buttons)", async () => {
    server.use(
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        expect(new URL(request.url).searchParams.get("visibility")).toBe("personal");
        return HttpResponse.json([MODULE_OAXACA, MODULE_TRANSIT]);
      }),
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        expect(new URL(request.url).searchParams.get("visibility")).toBe("personal");
        return HttpResponse.json([RESOURCE_LINKED, RESOURCE_UNLINKED, RESOURCE_UNLINKED_SONG]);
      }),
    );

    renderCreateLibrarySection();

    expect(await screen.findByRole("heading", { level: 2, name: "My Library" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "My Modules" })).toBeInTheDocument();

    const oaxacaLink = await screen.findByRole("link", { name: /Oaxaca Street Food/i });
    expect(oaxacaLink).toHaveAttribute("href", `/create/modules/${MODULE_OAXACA.id}`);
    expect(screen.getByRole("link", { name: /Metro & Transit/i })).toHaveAttribute(
      "href",
      `/create/modules/${MODULE_TRANSIT.id}`,
    );

    const unlinkedSection = screen.getByRole("region", { name: "Unlinked Resources" });
    expect(within(unlinkedSection).getByRole("heading", { level: 3, name: "Unlinked Resources" })).toBeInTheDocument();
    expect(await within(unlinkedSection).findByText("Street Market Bargaining")).toBeInTheDocument();
    expect(within(unlinkedSection).getByText("Café Bolero Lyrics")).toBeInTheDocument();
    expect(within(unlinkedSection).queryByText("Taco Stand Basics")).not.toBeInTheDocument();

    expect(within(unlinkedSection).getAllByRole("button", { name: "Add to module" })).toHaveLength(2);
    expect(within(unlinkedSection).queryByRole("link", { name: /Flashcards/i })).not.toBeInTheDocument();
    expect(within(unlinkedSection).queryByRole("button", { name: /Flashcards/i })).not.toBeInTheDocument();
  });

  it("filters both My Modules and Unlinked Resources via search input and clears cleanly", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () =>
        HttpResponse.json([MODULE_OAXACA, MODULE_TRANSIT]),
      ),
      http.get("http://localhost:8000/v1/resources", () =>
        HttpResponse.json([RESOURCE_LINKED, RESOURCE_UNLINKED, RESOURCE_UNLINKED_SONG]),
      ),
    );

    renderCreateLibrarySection();
    expect(await screen.findByText("Oaxaca Street Food")).toBeInTheDocument();

    const searchInput = screen.getByRole("searchbox", { name: "Search my library" });
    expect(searchInput.className).toContain("text-base");
    expect(searchInput.className).toContain("min-h-11");

    await user.type(searchInput, "market");
    expect(screen.queryByText("Oaxaca Street Food")).not.toBeInTheDocument();
    expect(screen.queryByText("Metro & Transit")).not.toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();
    expect(screen.queryByText("Café Bolero Lyrics")).not.toBeInTheDocument();

    const clearIconButton = screen.getByRole("button", { name: "Clear library search" });
    expect(clearIconButton.className).toContain("min-h-11");
    expect(clearIconButton.className).toContain("min-w-11");
    await user.click(clearIconButton);

    expect(searchInput).toHaveValue("");
    expect(screen.getByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();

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

  it("renders quiet 1-line helper note with no search bar and no repeated Create cards when library is empty", async () => {
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
    );

    renderCreateLibrarySection();

    expect(await screen.findByRole("heading", { level: 2, name: "My Library" })).toBeInTheDocument();
    expect(
      await screen.findByText("Modules and resources you create will appear here."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create module" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add resource" })).not.toBeInTheDocument();
  });

  it("opens ModulePickerSheet from Add to module, sends deduplicated PATCH /v1/modules/:id, updates cache, and shows success toast", async () => {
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

    renderCreateLibrarySection();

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

    renderCreateLibrarySection();

    expect(await screen.findByText("Street Market Bargaining")).toBeInTheDocument();
    const addToModuleLink = screen.getByRole("link", { name: "Add to module" });
    expect(addToModuleLink).toHaveAttribute("href", "/create/module");
    expect(addToModuleLink.className).toContain("min-h-11");
  });

  it("isolates module fetch 500 while showing all personal resources with explanatory note and hides Add to module, recovering on retry", async () => {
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

    renderCreateLibrarySection();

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

  it("isolates resource fetch 500 while My Modules remains rendered, and recovers on retry", async () => {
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

    renderCreateLibrarySection();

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
