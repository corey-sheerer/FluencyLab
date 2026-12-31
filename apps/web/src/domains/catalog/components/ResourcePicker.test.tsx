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
import { createContext, useContext, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { ResourcePicker } from "@/domains/catalog/components/ResourcePicker";
import { MAX_MODULE_RESOURCES, type CatalogResource } from "@/domains/catalog/schemas";
import { server } from "@/test/setup";

const TestSlotContext = createContext<ReactNode>(null);

function TestSlotOutlet() {
  return <>{useContext(TestSlotContext)}</>;
}

function makeResource(overrides: Partial<CatalogResource> = {}): CatalogResource {
  return {
    schema_version: "1.0",
    id: "VOCAB-0000000000000001",
    language: "es",
    resource_type: "vocabulary",
    visibility: "personal",
    owner_user_id: "uid-alice",
    curation_status: "private",
    cefr_level: "A2",
    title: "Market Phrases",
    visual_icon: "lucide:library",
    updated_at: "2026-12-22T12:00:00Z",
    ...overrides,
  };
}

function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
      },
    },
  });
}

function renderPicker(
  ui: ReactNode,
  queryClient: QueryClient = createTestQueryClient(),
) {
  const history = createMemoryHistory({ initialEntries: ["/"] });
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: TestSlotOutlet,
  });
  const createResourcesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/resources",
    validateSearch: (search: Record<string, unknown>): { module?: string } =>
      typeof search.module === "string" ? { module: search.module } : {},
    component: () => <div>Create resources target</div>,
  });
  const routeTree = rootRoute.addChildren([indexRoute, createResourcesRoute]);
  const router = createRouter({ routeTree, history });

  const view = render(
    <QueryClientProvider client={queryClient}>
      <TestSlotContext.Provider value={ui}>
        <RouterProvider router={router} />
      </TestSlotContext.Provider>
    </QueryClientProvider>,
  );

  return {
    queryClient,
    history,
    ...view,
    rerenderPicker: (nextUi: ReactNode) => {
      view.rerender(
        <QueryClientProvider client={queryClient}>
          <TestSlotContext.Provider value={nextUi}>
            <RouterProvider router={router} />
          </TestSlotContext.Provider>
        </QueryClientProvider>,
      );
    },
  };
}

describe("ResourcePicker", () => {
  it("issues zero resource requests while closed", async () => {
    let personalCalls = 0;
    let globalCalls = 0;

    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") personalCalls += 1;
        if (visibility === "global") globalCalls += 1;
        return HttpResponse.json([]);
      }),
    );

    renderPicker(
      <ResourcePicker
        open={false}
        onOpenChange={vi.fn()}
        existingResourceIds={[]}
        onConfirm={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(personalCalls).toBe(0);
    expect(globalCalls).toBe(0);
  });

  it("defaults to My Resources when personal resources exist, connects tabpanel aria-controls, and lazily fetches Catalog on tab switch", async () => {
    const user = userEvent.setup();
    const personalItem = makeResource({
      id: "VOCAB-00000000000000P1",
      title: "My Kitchen List",
      visibility: "personal",
    });
    const globalItem = makeResource({
      id: "SONG-00000000000000G1",
      resource_type: "song",
      title: "La Bamba",
      visibility: "global",
      owner_user_id: null,
      curation_status: "approved",
      cefr_level: "B1",
    });

    let personalCalls = 0;
    let globalCalls = 0;
    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalCalls += 1;
          return HttpResponse.json([personalItem]);
        }
        if (visibility === "global") {
          globalCalls += 1;
          return HttpResponse.json([globalItem]);
        }
        return HttpResponse.json([]);
      }),
    );

    renderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={[]}
        onConfirm={vi.fn()}
      />,
    );

    const personalRow = await screen.findByRole("button", { name: /My Kitchen List/i });
    expect(within(personalRow).getByText("Personal")).toBeInTheDocument();
    expect(personalCalls).toBe(1);
    expect(globalCalls).toBe(0);

    const personalTab = screen.getByRole("tab", { name: "My Resources" });
    expect(personalTab).toHaveAttribute("aria-selected", "true");
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("id", personalTab.getAttribute("aria-controls"));

    const catalogTab = screen.getByRole("tab", { name: "Catalog" });
    await user.click(catalogTab);

    const globalRow = await screen.findByRole("button", { name: /La Bamba/i });
    expect(within(globalRow).getByText("Catalog")).toBeInTheDocument();
    expect(globalCalls).toBe(1);
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "id",
      catalogTab.getAttribute("aria-controls"),
    );
  });

  it("smart-defaults to Catalog with SPA helper link when user has zero personal resources", async () => {
    const user = userEvent.setup();
    const globalItem = makeResource({
      id: "VOCAB-00000000000000G1",
      title: "Travel Essentials",
      visibility: "global",
      owner_user_id: null,
      curation_status: "approved",
    });

    let personalCalls = 0;
    let globalCalls = 0;
    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalCalls += 1;
          return HttpResponse.json([]);
        }
        if (visibility === "global") {
          globalCalls += 1;
          return HttpResponse.json([globalItem]);
        }
        return HttpResponse.json([]);
      }),
    );

    const { history } = renderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={[]}
        onConfirm={vi.fn()}
        createResourceModuleId="MOD-0000000000000001"
      />,
    );

    expect(await screen.findByRole("button", { name: /Travel Essentials/i })).toBeInTheDocument();
    expect(personalCalls).toBe(1);
    expect(globalCalls).toBe(1);
    expect(screen.getByRole("tab", { name: "Catalog" })).toHaveAttribute("aria-selected", "true");

    const helperLink = screen.getByRole("link", { name: "Create your own resource" });
    expect(helperLink).toHaveAttribute(
      "href",
      "/create/resources?module=MOD-0000000000000001",
    );
    expect(helperLink).toHaveClass("min-h-11");

    await user.click(screen.getByRole("tab", { name: "My Resources" }));
    expect(
      screen.getByText("You haven't created any personal resources yet."),
    ).toBeInTheDocument();
    const emptyLink = screen.getByRole("link", { name: "Create your own resource" });
    expect(emptyLink).toHaveAttribute(
      "href",
      "/create/resources?module=MOD-0000000000000001",
    );

    await user.click(emptyLink);
    await waitFor(() => {
      expect(history.location.pathname).toBe("/create/resources");
      expect(history.location.search).toBe("?module=MOD-0000000000000001");
    });
  });

  it("filters active tab by title and renders a calm empty search state", async () => {
    const user = userEvent.setup();
    const first = makeResource({ id: "VOCAB-0000000000000001", title: "Café & Pastries" });
    const second = makeResource({ id: "VOCAB-0000000000000002", title: "Train Station" });

    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") return HttpResponse.json([first, second]);
        return HttpResponse.json([]);
      }),
    );

    renderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={[]}
        onConfirm={vi.fn()}
      />,
    );

    await screen.findByRole("button", { name: /Café & Pastries/i });

    const searchInput = screen.getByRole("searchbox", { name: "Search resources" });
    expect(searchInput).toHaveClass("min-h-11", "text-base");

    await user.type(searchInput, "cafe");
    expect(screen.getByRole("button", { name: /Café & Pastries/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Train Station/i })).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, "astronomy");
    expect(screen.getByText('No resources match "astronomy".')).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("button", { name: /Train Station/i })).toBeInTheDocument();
  });

  it("marks existing resources as Added without aria-pressed, supports cross-tab multi-select, and disables rows+CTA while submitting", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    const existingPersonal = makeResource({
      id: "VOCAB-0000000000000001",
      title: "Already Attached",
      visibility: "personal",
    });
    const selectablePersonal = makeResource({
      id: "VOCAB-0000000000000002",
      title: "Street Market",
      resource_type: "vocabulary",
      visibility: "personal",
    });
    const selectableGlobal = makeResource({
      id: "STORY-0000000000000003",
      title: "Plaza Mayor Story",
      resource_type: "story",
      visibility: "global",
      owner_user_id: null,
      curation_status: "approved",
    });

    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          return HttpResponse.json([existingPersonal, selectablePersonal]);
        }
        return HttpResponse.json([selectableGlobal]);
      }),
    );

    const { rerenderPicker } = renderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={[existingPersonal.id]}
        onConfirm={onConfirm}
      />,
    );

    const addedRow = await screen.findByRole("button", { name: /Already Attached/i });
    expect(addedRow).toBeDisabled();
    expect(addedRow).not.toHaveAttribute("aria-pressed");
    expect(within(addedRow).getByText("Added")).toBeInTheDocument();

    const confirmBtn = screen.getByRole("button", { name: "Add resources" });
    expect(confirmBtn).toBeDisabled();
    expect(confirmBtn).toHaveClass("min-h-11", "w-full");

    const personalRow = screen.getByRole("button", { name: /Street Market/i });
    expect(personalRow).toHaveClass("min-h-11");
    await user.click(personalRow);
    expect(personalRow).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Add 1 resource" })).toBeEnabled();

    await user.click(screen.getByRole("tab", { name: "Catalog" }));
    const globalRow = await screen.findByRole("button", { name: /Plaza Mayor Story/i });
    await user.click(globalRow);
    expect(globalRow).toHaveAttribute("aria-pressed", "true");

    const addTwoBtn = screen.getByRole("button", { name: "Add 2 resources" });
    await user.click(addTwoBtn);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith([
      {
        id: "VOCAB-0000000000000002",
        resource_type: "vocabulary",
        title: "Street Market",
      },
      {
        id: "STORY-0000000000000003",
        resource_type: "story",
        title: "Plaza Mayor Story",
      },
    ]);

    rerenderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={[existingPersonal.id]}
        onConfirm={onConfirm}
        isSubmitting
      />,
    );
    expect(screen.getByRole("button", { name: /Plaza Mayor Story/i })).toBeDisabled();
    const submittingBtn = screen.getByRole("button", { name: "Add 2 resources" });
    expect(submittingBtn).toBeDisabled();
    expect(submittingBtn).toHaveAttribute("aria-busy", "true");
  });

  it("enforces the 50-resource cap by disabling remaining unchecked items and showing the limit warning", async () => {
    const user = userEvent.setup();
    const existingIds = Array.from(
      { length: MAX_MODULE_RESOURCES - 1 },
      (_, idx) => `VOCAB-${String(idx).padStart(16, "0")}`,
    );

    const candidateOne = makeResource({
      id: "VOCAB-00000000000000A1",
      title: "Slot 50 Item",
    });
    const candidateTwo = makeResource({
      id: "VOCAB-00000000000000A2",
      title: "Overflow Item",
    });

    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") return HttpResponse.json([candidateOne, candidateTwo]);
        return HttpResponse.json([]);
      }),
    );

    renderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={existingIds}
        onConfirm={vi.fn()}
      />,
    );

    const rowOne = await screen.findByRole("button", { name: /Slot 50 Item/i });
    const rowTwo = screen.getByRole("button", { name: /Overflow Item/i });

    expect(rowOne).toBeEnabled();
    expect(rowTwo).toBeEnabled();
    expect(screen.queryByText("Modules can hold up to 50 resources.")).not.toBeInTheDocument();

    await user.click(rowOne);

    expect(rowOne).toHaveAttribute("aria-pressed", "true");
    expect(rowOne).toBeEnabled();
    expect(rowTwo).toBeDisabled();
    expect(screen.getByText("Modules can hold up to 50 resources.")).toBeInTheDocument();

    await user.click(rowOne);
    expect(rowTwo).toBeEnabled();
    expect(screen.queryByText("Modules can hold up to 50 resources.")).not.toBeInTheDocument();
  });

  it("handles independent per-tab errors and recovers via Try again without breaking the other tab", async () => {
    const user = userEvent.setup();
    let personalFail = true;
    const recoveredPersonal = makeResource({
      id: "VOCAB-00000000000000P9",
      title: "Recovered Personal",
    });
    const globalItem = makeResource({
      id: "VOCAB-00000000000000G9",
      title: "Available Catalog Item",
      visibility: "global",
      owner_user_id: null,
      curation_status: "approved",
    });

    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          if (personalFail) {
            return HttpResponse.json(
              {
                title: "Server error",
                status: 500,
                detail: "Personal resources unavailable.",
                error_code: "internal_error",
              },
              { status: 500 },
            );
          }
          return HttpResponse.json([recoveredPersonal]);
        }
        return HttpResponse.json([globalItem]);
      }),
    );

    renderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={[]}
        onConfirm={vi.fn()}
      />,
    );

    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert).toHaveTextContent("Personal resources unavailable.");
    const retryButton = screen.getByRole("button", { name: "Try again" });
    expect(retryButton).toHaveClass("min-h-11");

    await user.click(screen.getByRole("tab", { name: "Catalog" }));
    expect(await screen.findByRole("button", { name: /Available Catalog Item/i })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "My Resources" }));
    personalFail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("button", { name: /Recovered Personal/i })).toBeInTheDocument();
  });

  it("resets transient selections and search when closed and reopened", async () => {
    const user = userEvent.setup();
    const item = makeResource({ id: "VOCAB-0000000000000001", title: "Breakfast Foods" });

    server.use(
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([item])),
    );

    const { rerenderPicker } = renderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={[]}
        onConfirm={vi.fn()}
      />,
    );

    const row = await screen.findByRole("button", { name: /Breakfast Foods/i });
    await user.click(row);
    await user.type(screen.getByRole("searchbox", { name: "Search resources" }), "break");
    expect(screen.getByRole("button", { name: "Add 1 resource" })).toBeEnabled();

    rerenderPicker(
      <ResourcePicker
        open={false}
        onOpenChange={vi.fn()}
        existingResourceIds={[]}
        onConfirm={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    rerenderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={[]}
        onConfirm={vi.fn()}
      />,
    );

    const reopenedRow = await screen.findByRole("button", { name: /Breakfast Foods/i });
    expect(reopenedRow).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("searchbox", { name: "Search resources" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "Add resources" })).toBeDisabled();
  });

  it("renders custom resource visual_icon and falls back to resourceTypeIcon when visual_icon is invalid", async () => {
    const customItem = makeResource({
      id: "VOCAB-00000000000000C1",
      title: "Cooking Verbs",
      resource_type: "vocabulary",
      visual_icon: "fluent-emoji-flat:shallow-pan-of-food",
    });
    const invalidSong = makeResource({
      id: "SONG-00000000000000C2",
      title: "Guitar Ballad",
      resource_type: "song",
      visual_icon: "mdi:music",
    });
    const emptyVocab = makeResource({
      id: "VOCAB-00000000000000C3",
      title: "Everyday Nouns",
      resource_type: "vocabulary",
      visual_icon: "",
    });

    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          return HttpResponse.json([customItem, invalidSong, emptyVocab]);
        }
        return HttpResponse.json([]);
      }),
    );

    renderPicker(
      <ResourcePicker
        open
        onOpenChange={vi.fn()}
        existingResourceIds={[]}
        onConfirm={vi.fn()}
      />,
    );

    const customRow = await screen.findByRole("button", { name: /Cooking Verbs/i });
    const songRow = screen.getByRole("button", { name: /Guitar Ballad/i });
    const emptyRow = screen.getByRole("button", { name: /Everyday Nouns/i });

    expect(
      customRow.querySelector('[data-icon="fluent-emoji-flat:shallow-pan-of-food"]'),
    ).toBeInTheDocument();
    expect(songRow.querySelector('[data-icon="lucide:music"]')).toBeInTheDocument();
    expect(emptyRow.querySelector('[data-icon="lucide:library"]')).toBeInTheDocument();
  });
});
