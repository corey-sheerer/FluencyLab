import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";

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

function renderMyLibraryTab() {
  const history = createMemoryHistory({ initialEntries: ["/catalog?tab=library"] });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={client}>
        <Outlet />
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
    resetHttpAuth();
  });

  it("renders unified recency-ordered grid with type badges, study launches (?from=library), no Personal pill, and zero authoring controls", async () => {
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
    expect(screen.getByRole("link", { name: /Metro & Transit/i })).toHaveAttribute(
      "href",
      `/modules/${MODULE_TRANSIT.id}`,
    );

    expect(screen.queryByRole("heading", { name: "My Modules" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Unlinked Resources" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Personal, only visible to you")).not.toBeInTheDocument();

    const list = screen.getByRole("list");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(within(items[0]!).getByText("Street Market Bargaining")).toBeInTheDocument();
    expect(within(items[0]!).getByText("Vocabulary")).toBeInTheDocument();
    expect(within(items[1]!).getByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(within(items[1]!).getByText("Module")).toBeInTheDocument();
    expect(within(items[2]!).getByText("Metro & Transit")).toBeInTheDocument();
    expect(within(items[3]!).getByText("Café Bolero Lyrics")).toBeInTheDocument();
    expect(within(items[3]!).getByText("Song")).toBeInTheDocument();

    expect(screen.queryByText("Taco Stand Basics")).not.toBeInTheDocument();

    const flashcardsLinks = screen.getAllByRole("link", { name: "Flashcards" });
    expect(flashcardsLinks).toHaveLength(1);
    expect(flashcardsLinks[0]).toHaveAttribute(
      "href",
      `/resources/${RESOURCE_UNLINKED.id}/flashcards?from=library`,
    );
    expect(screen.queryByRole("button", { name: /Add to module/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add to module/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New module/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /New module/i })).not.toBeInTheDocument();
  });

  it("switches All / Modules / Resources filter pills and shows calm empty filter state when a filter has 0 items", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () =>
        HttpResponse.json([MODULE_OAXACA, MODULE_TRANSIT]),
      ),
      http.get("http://localhost:8000/v1/resources", () =>
        HttpResponse.json([RESOURCE_LINKED, RESOURCE_UNLINKED]),
      ),
    );

    renderMyLibraryTab();
    expect(await screen.findByText("Oaxaca Street Food")).toBeInTheDocument();

    const filterGroup = screen.getByRole("group", { name: "Filter library by type" });
    await user.click(within(filterGroup).getByRole("button", { name: /^Modules\s*2$/i }));
    expect(screen.getByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.queryByText("Street Market Bargaining")).not.toBeInTheDocument();

    await user.click(within(filterGroup).getByRole("button", { name: /^Resources\s*1$/i }));
    expect(screen.queryByText("Oaxaca Street Food")).not.toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();

    await user.click(within(filterGroup).getByRole("button", { name: /^All\s*3$/i }));
    expect(screen.getByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.getByText("Street Market Bargaining")).toBeInTheDocument();
  });

  it("filters unified library by search and supports Clear search", async () => {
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

  it("shows filter pills even with 1 module and 0 standalone resources, with empty state on Resources pill", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([MODULE_OAXACA])),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([RESOURCE_LINKED])),
    );

    renderMyLibraryTab();

    expect(await screen.findByText("Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Unlinked Resources" })).not.toBeInTheDocument();
    expect(screen.queryByText(/personal library is empty/i)).not.toBeInTheDocument();

    const filterGroup = screen.getByRole("group", { name: "Filter library by type" });
    await user.click(within(filterGroup).getByRole("button", { name: /^Resources\s*0$/i }));
    expect(screen.getByText("No standalone resources yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByText("Oaxaca Street Food")).toBeInTheDocument();
  });

  it("renders the empty library card with Create module and Add resource CTAs and hides search input when 0 modules and 0 resources exist", async () => {
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
    );

    renderMyLibraryTab();

    expect(
      await screen.findByRole("heading", { name: "Your personal library is empty" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("searchbox", { name: "Search my library" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Filter library by type" })).not.toBeInTheDocument();

    const createModuleCta = screen.getByRole("link", { name: "Create module" });
    const addResourceCta = screen.getByRole("link", { name: "Add resource" });
    expect(createModuleCta).toHaveAttribute("href", "/create/module");
    expect(addResourceCta).toHaveAttribute("href", "/create/resources");
    expect(createModuleCta.className).toContain("min-h-11");
    expect(addResourceCta.className).toContain("min-h-11");
  });

  it("renders standalone unlinked resource study launch without Add to module when 0 personal modules exist and shows calm state on Modules filter", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([RESOURCE_UNLINKED])),
    );

    renderMyLibraryTab();

    expect(await screen.findByText("Street Market Bargaining")).toBeInTheDocument();
    const flashcardsLink = screen.getByRole("link", { name: "Flashcards" });
    expect(flashcardsLink).toHaveAttribute(
      "href",
      `/resources/${RESOURCE_UNLINKED.id}/flashcards?from=library`,
    );
    expect(screen.queryByRole("button", { name: /Add to module/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add to module/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New module/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /New module/i })).not.toBeInTheDocument();

    const filterGroup = screen.getByRole("group", { name: "Filter library by type" });
    await user.click(within(filterGroup).getByRole("button", { name: /^Modules\s*0$/i }));
    expect(screen.getByText("No modules yet.")).toBeInTheDocument();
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
    expect(screen.getByRole("link", { name: "Flashcards" })).toHaveAttribute(
      "href",
      `/resources/${RESOURCE_UNLINKED.id}/flashcards?from=library`,
    );
  });

  it("isolates resource fetch 500 while loaded modules still render, and recovers on retry", async () => {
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

  it("renders custom resource visual_icon and falls back to resourceTypeIcon when visual_icon is invalid", async () => {
    const customIconResource: CatalogResource = {
      ...RESOURCE_UNLINKED,
      id: "VOCAB-0000000000000010",
      title: "Travel & Flights",
      resource_type: "vocabulary",
      visual_icon: "lucide:plane",
      updated_at: "2026-12-23T12:00:00Z",
    };
    const invalidIconSong: CatalogResource = {
      ...RESOURCE_UNLINKED_SONG,
      id: "SONG-0000000000000011",
      title: "Acoustic Ballad",
      resource_type: "song",
      visual_icon: "mdi:music",
      updated_at: "2026-12-23T11:00:00Z",
    };
    const emptyIconVocab: CatalogResource = {
      ...RESOURCE_UNLINKED,
      id: "VOCAB-0000000000000012",
      title: "Daily Verbs",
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

    renderMyLibraryTab();

    expect(await screen.findByText("Travel & Flights")).toBeInTheDocument();
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]!.querySelector('[data-icon="lucide:plane"]')).toBeInTheDocument();
    expect(items[1]!.querySelector('[data-icon="lucide:music"]')).toBeInTheDocument();
    expect(items[2]!.querySelector('[data-icon="lucide:library"]')).toBeInTheDocument();
  });
});
