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
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { ModulePickerSheet } from "@/domains/catalog/components/ModulePickerSheet";
import { MAX_MODULE_RESOURCES, type CatalogModule } from "@/domains/catalog/schemas";

function makeModule(overrides: Partial<CatalogModule> = {}): CatalogModule {
  return {
    schema_version: "1.0",
    id: "MOD-0000000000000001",
    slug: "everyday-spanish",
    language: "es",
    visibility: "personal",
    owner_user_id: "uid-alice",
    curation_status: "private",
    cefr_level: "A2",
    title: "Everyday Spanish",
    description: "Core phrases for daily conversation.",
    visual_icon: "lucide:book-open",
    resources: [],
    updated_at: "2026-12-21T12:00:00Z",
    ...overrides,
  };
}

function renderSheet(ui: ReactNode) {
  const history = createMemoryHistory({ initialEntries: ["/"] });
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => <>{ui}</>,
  });
  const createModuleRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/module",
    component: () => <div>Create module target</div>,
  });
  const routeTree = rootRoute.addChildren([indexRoute, createModuleRoute]);
  const router = createRouter({ routeTree, history });

  return {
    history,
    ...render(<RouterProvider router={router} />),
  };
}

describe("ModulePickerSheet", () => {
  it("renders eligible, already-added, and full modules with proper disabled states and selection callback", async () => {
    const user = userEvent.setup();
    const onSelectModule = vi.fn();
    const targetResourceId = "VOCAB-0000000000000001";

    const eligibleModule = makeModule({
      id: "MOD-0000000000000001",
      title: "Travel Essentials",
      cefr_level: "B1",
      resources: [
        {
          id: "VOCAB-0000000000000099",
          resource_type: "vocabulary",
          title: "Airport Signs",
        },
      ],
    });

    const alreadyLinkedModule = makeModule({
      id: "MOD-0000000000000002",
      title: "Kitchen Spanish",
      cefr_level: null,
      resources: [
        {
          id: targetResourceId,
          resource_type: "vocabulary",
          title: "Kitchen Tools",
        },
      ],
    });

    const fullModule = makeModule({
      id: "MOD-0000000000000003",
      title: "Mega Deck",
      cefr_level: "C1",
      resources: Array.from({ length: MAX_MODULE_RESOURCES }, (_, index) => ({
        id: `VOCAB-${String(index + 100).padStart(16, "0")}`,
        resource_type: "vocabulary" as const,
        title: `Item ${index + 1}`,
      })),
    });

    renderSheet(
      <ModulePickerSheet
        open
        onOpenChange={vi.fn()}
        resourceId={targetResourceId}
        resourceTitle="Kitchen Tools"
        modules={[eligibleModule, alreadyLinkedModule, fullModule]}
        onSelectModule={onSelectModule}
      />,
    );

    expect(await screen.findByRole("heading", { name: "Add to module" })).toBeInTheDocument();
    expect(screen.getByText("Kitchen Tools")).toBeInTheDocument();

    const eligibleRow = screen.getByRole("button", { name: /Travel Essentials/i });
    expect(eligibleRow).toBeEnabled();
    expect(eligibleRow).toHaveClass("min-h-11");
    expect(within(eligibleRow).getByText("1 resource")).toBeInTheDocument();
    expect(within(eligibleRow).getByText("B1")).toBeInTheDocument();

    const addedRow = screen.getByRole("button", { name: /Kitchen Spanish/i });
    expect(addedRow).toBeDisabled();
    expect(within(addedRow).getByText("Added")).toBeInTheDocument();

    const fullRow = screen.getByRole("button", { name: /Mega Deck/i });
    expect(fullRow).toBeDisabled();
    expect(within(fullRow).getByText("50 resources")).toBeInTheDocument();
    expect(within(fullRow).getByText("Full")).toBeInTheDocument();

    await user.click(addedRow);
    await user.click(fullRow);
    expect(onSelectModule).not.toHaveBeenCalled();

    await user.click(eligibleRow);
    expect(onSelectModule).toHaveBeenCalledTimes(1);
    expect(onSelectModule).toHaveBeenCalledWith(eligibleModule);
  });

  it("disables all rows and marks the pending row while pendingModuleId is set", async () => {
    const first = makeModule({ id: "MOD-0000000000000001", title: "First Module" });
    const second = makeModule({ id: "MOD-0000000000000002", title: "Second Module" });

    renderSheet(
      <ModulePickerSheet
        open
        onOpenChange={vi.fn()}
        resourceId="VOCAB-0000000000000001"
        resourceTitle="Market Phrases"
        modules={[first, second]}
        onSelectModule={vi.fn()}
        pendingModuleId={first.id}
      />,
    );

    const firstRow = await screen.findByRole("button", { name: /First Module/i });
    const secondRow = screen.getByRole("button", { name: /Second Module/i });

    expect(firstRow).toBeDisabled();
    expect(firstRow).toHaveAttribute("aria-busy", "true");
    expect(within(firstRow).getByText("Adding…")).toBeInTheDocument();
    expect(secondRow).toBeDisabled();
  });

  it("renders a calm empty state with an SPA link to /create/module when modules is empty", async () => {
    const user = userEvent.setup();
    const { history } = renderSheet(
      <ModulePickerSheet
        open
        onOpenChange={vi.fn()}
        resourceId="VOCAB-0000000000000001"
        resourceTitle="Market Phrases"
        modules={[]}
        onSelectModule={vi.fn()}
      />,
    );

    expect(await screen.findByText("You don't have any personal modules yet.")).toBeInTheDocument();
    const createLink = screen.getByRole("link", { name: "Create module" });
    expect(createLink).toHaveAttribute("href", "/create/module");
    expect(createLink).toHaveClass("min-h-11");

    await user.click(createLink);
    await waitFor(() => {
      expect(history.location.pathname).toBe("/create/module");
    });
  });
});
