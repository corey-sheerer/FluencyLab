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
  const createResourcesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/resources",
    component: () => <div>Create resources page</div>,
  });
  const manageModuleRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/modules/$moduleId",
    component: () => <div>Manage module page</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRouteObj,
      createModuleRoute,
      createResourcesRoute,
      manageModuleRoute,
    ]),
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

  it("renders unified recency-ordered grid with type badges, no Personal pill, no stacked headings, and Add to module ONLY", async () => {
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
    expect(screen.queryByRole("heading", { name: "My Modules" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Unlinked Resources" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Personal, only visible to you")).not.toBeInTheDocument();

    const oaxacaLink = await screen.findByRole("link", { name: /Oaxaca Street Food/i });
    expect(oaxacaLink).toHaveAttribute("href", `/create/modules/${MODULE_OAXACA.id}`);
    expect(screen.getByRole("link", { name: /Metro & Transit/i })).toHaveAttribute(
      "href",
      `/create/modules/${MODULE_TRANSIT.id}`,
    );

    const list = screen.getByRole("list");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(4);

    // Interleaved strictly by updated_at desc:
    // RESOURCE_UNLINKED (Dec 22 10:00) -> MODULE_OAXACA (Dec 21 18:00) -> MODULE_TRANSIT (Dec 20 12:00) -> RESOURCE_UNLINKED_SONG (Dec 20 09:00)
    expect(within(items[0]!).getByText("Street Market Bargaining")).toBeInTheDocument();
    expect(within(items[0]!).getByText("Vocabulary")).toBeInTheDocument();
    expect(within(items[1]!).getByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(within(items[1]!).getByText("Module")).toBeInTheDocument();
    expect(within(items[2]!).getByText("Metro & Transit")).toBeInTheDocument();
    expect(within(items[2]!).getByText("Module")).toBeInTheDocument();
    expect(within(items[3]!).getByText("Café Bolero Lyrics")).toBeInTheDocument();
    expect(within(items[3]!).getByText("Song")).toBeInTheDocument();

    expect(screen.queryByText("Taco Stand Basics")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add to module" })).toHaveLength(2);
    expect(screen.queryByRole("link", { name: /Flashcards/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Flashcards/i })).not.toBeInTheDocument();
  });

  it("filters unified grid by All / Modules / Resources pills with counts and handles empty filter state", async () => {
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

    const filterGroup = screen.getByRole("group", { name: "Filter library by type" });
    const allPill = within(filterGroup).getByRole("button", { name: /^All\s*4$/i });
    const modulesPill = within(filterGroup).getByRole("button", { name: /^Modules\s*2$/i });
    const resourcesPill = within(filterGroup).getByRole("button", { name: /^Resources\s*2$/i });

    expect(allPill).toHaveAttribute("aria-pressed", "true");
    expect(allPill.className).toContain("min-h-11");
    expect(modulesPill).toHaveAttribute("aria-pressed", "false");
    expect(modulesPill.className).toContain("min-h-11");
    expect(resourcesPill).toHaveAttribute("aria-pressed", "false");
    expect(resourcesPill.className).toContain("min-h-11");

    await user.click(modulesPill);
    expect(modulesPill).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.getByText("Metro & Transit")).toBeInTheDocument();
    expect(screen.queryByText("Street Market Bargaining")).not.toBeInTheDocument();
    expect(screen.queryByText("Café Bolero Lyrics")).not.toBeInTheDocument();

    await user.click(resourcesPill);
    expect(resourcesPill).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Oaxaca Street Food")).not.toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();
    expect(screen.getByText("Café Bolero Lyrics")).toBeInTheDocument();

    await user.click(allPill);
    expect(allPill).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();
  });

  it("shows calm empty filter state when filtering to Resources with 0 standalone resources and resets on Show all", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([MODULE_OAXACA])),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([RESOURCE_LINKED])),
    );

    renderCreateLibrarySection();
    expect(await screen.findByText("Oaxaca Street Food")).toBeInTheDocument();

    const filterGroup = screen.getByRole("group", { name: "Filter library by type" });
    await user.click(within(filterGroup).getByRole("button", { name: /^Resources\s*0$/i }));

    expect(screen.getByText("No standalone resources yet.")).toBeInTheDocument();
    const addResourceLink = screen.getByRole("link", { name: "Add resource" });
    expect(addResourceLink).toHaveAttribute("href", "/create/resources");
    expect(addResourceLink.className).toContain("min-h-11");

    const showAllButton = screen.getByRole("button", { name: "Show all" });
    expect(showAllButton.className).toContain("min-h-11");
    await user.click(showAllButton);

    expect(screen.getByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.queryByText("No standalone resources yet.")).not.toBeInTheDocument();
  });

  it("filters unified library via search input and clears cleanly", async () => {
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

  it("renders quiet 1-line helper note with no search bar, filter pills, or Create cards when library is empty", async () => {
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
    expect(screen.queryByRole("group", { name: "Filter library by type" })).not.toBeInTheDocument();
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
    expect(screen.queryByText("Street Market Bargaining")).not.toBeInTheDocument();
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

  it("isolates resource fetch 500 while loaded modules remain rendered, and recovers on retry", async () => {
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

  it("renders custom resource visual_icon and falls back to resourceTypeIcon when visual_icon is invalid", async () => {
    const customIconResource: CatalogResource = {
      ...RESOURCE_UNLINKED,
      id: "VOCAB-0000000000000010",
      title: "Kitchen Utensils",
      resource_type: "vocabulary",
      visual_icon: "fluent-emoji-flat:shallow-pan-of-food",
      updated_at: "2026-12-23T12:00:00Z",
    };
    const invalidIconSong: CatalogResource = {
      ...RESOURCE_UNLINKED_SONG,
      id: "SONG-0000000000000011",
      title: "Bolero Night",
      resource_type: "song",
      visual_icon: "twemoji:musical-note",
      updated_at: "2026-12-23T11:00:00Z",
    };
    const emptyIconVocab: CatalogResource = {
      ...RESOURCE_UNLINKED,
      id: "VOCAB-0000000000000012",
      title: "Basic Nouns",
      resource_type: "vocabulary",
      visual_icon: "",
      updated_at: "2026-12-23T10:00:00Z",
    };

    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/resources", () =>
        HttpResponse.json([customIconResource, invalidIconSong, emptyIconVocab]),
      ),
    );

    renderCreateLibrarySection();

    expect(await screen.findByText("Kitchen Utensils")).toBeInTheDocument();
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(
      items[0]!.querySelector('[data-icon="fluent-emoji-flat:shallow-pan-of-food"]'),
    ).toBeInTheDocument();
    expect(items[1]!.querySelector('[data-icon="lucide:music"]')).toBeInTheDocument();
    expect(items[2]!.querySelector('[data-icon="lucide:library"]')).toBeInTheDocument();
  });
});
