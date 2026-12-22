import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { CreatePage } from "./CreatePage";

function renderCreatePage(isSignedOut?: boolean, librarySlot?: ReactNode) {
  const history = createMemoryHistory({ initialEntries: ["/create"] });
  const rootRoute = createRootRoute();
  const createHubRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create",
    component: () => <CreatePage isSignedOut={isSignedOut} librarySlot={librarySlot} />,
  });
  const createModuleRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/module",
    component: () => <div>Module target</div>,
  });
  const createResourcesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/resources",
    component: () => <div>Resources target</div>,
  });
  const routeTree = rootRoute.addChildren([createHubRoute, createModuleRoute, createResourcesRoute]);
  const router = createRouter({ routeTree, history });

  return render(<RouterProvider router={router} />);
}

describe("CreatePage", () => {
  it("renders the 2-option Create Hub with clean heading outline, exact subtitles, and min-h-11 links", async () => {
    renderCreatePage();

    expect(
      await screen.findByRole("heading", { level: 2, name: "What would you like to create?" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Create a Module" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Create a Learning Resource" }),
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        "Organize related resources into a thematic study path. Modules group content without duplicating it.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Add study content like Vocabulary lists (more types may come later). Study standalone or attach to a Module.",
      ),
    ).toBeInTheDocument();

    expect(screen.queryByText(/ResourceRef/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByText("Your creations")).not.toBeInTheDocument();

    const moduleLink = screen.getByRole("link", { name: /Create a Module/i });
    const resourcesLink = screen.getByRole("link", { name: /Create a Learning Resource/i });

    expect(moduleLink).toHaveAttribute("href", "/create/module");
    expect(resourcesLink).toHaveAttribute("href", "/create/resources");
    expect(moduleLink).toHaveClass("min-h-11");
    expect(resourcesLink).toHaveClass("min-h-11");
  });

  it("shows the signed-out save cue only when isSignedOut is true", async () => {
    const signedIn = renderCreatePage(false);

    await screen.findByRole("heading", { level: 2, name: "What would you like to create?" });
    expect(screen.queryByText("Personal · Sign in to save")).not.toBeInTheDocument();
    signedIn.unmount();

    renderCreatePage(true);

    expect(await screen.findByText("Personal · Sign in to save")).toBeInTheDocument();
  });

  it("renders librarySlot below the 2 hub cards when passed and omits it cleanly when absent", async () => {
    const withoutSlot = renderCreatePage(false);

    await screen.findByRole("heading", { level: 2, name: "What would you like to create?" });
    expect(screen.queryByTestId("create-library-slot")).not.toBeInTheDocument();
    withoutSlot.unmount();

    renderCreatePage(
      false,
      <section data-testid="create-library-slot">
        <h2>My Library</h2>
      </section>,
    );

    const hubHeading = await screen.findByRole("heading", {
      level: 2,
      name: "What would you like to create?",
    });
    const slotSection = screen.getByTestId("create-library-slot");
    expect(slotSection).toBeInTheDocument();
    expect(hubHeading.compareDocumentPosition(slotSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});
