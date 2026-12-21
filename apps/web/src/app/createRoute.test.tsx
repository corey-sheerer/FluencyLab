import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { App } from "@/App";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";
import { resetHttpAuth } from "@/lib/http/request";
import { server } from "@/test/setup";

const COOKING_MODULE = {
  schema_version: "1.0",
  id: "MOD-A17C4E90B2D86F31",
  slug: "spanish-cooking",
  language: "es",
  visibility: "global",
  owner_user_id: null,
  curation_status: "approved",
  cefr_level: "A2",
  title: "Cooking & Kitchen",
  description: "Kitchen Spanish for the stove.",
  visual_icon: "fluent-emoji-flat:shallow-pan-of-food",
  resources: [
    {
      id: "VOCAB-8DFE31A04C92B7E1",
      resource_type: "vocabulary",
      title: "Cooking & Kitchen Vocabulary",
    },
  ],
  updated_at: "2026-11-28T17:41:00Z",
};

function renderCreateApp(initialEntry = "/create") {
  const history = createMemoryHistory({ initialEntries: [initialEntry] });
  const adapter = createMemoryAuthAdapter({ initialState: null });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }

  return {
    history,
    ...render(<App history={history} authAdapter={adapter} />, { wrapper: Wrapper }),
  };
}

describe("/create route integration", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("displays Create header, marks Create nav active, and activates Learning Resources by default", async () => {
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])));

    renderCreateApp("/create");

    expect(await screen.findByRole("heading", { level: 1, name: "Create" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("tab", { name: "Learning Resources" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Modules" })).toHaveAttribute("aria-selected", "false");

    const group = screen.getByRole("group", { name: "Learning Resource types" });
    expect(within(group).getAllByRole("button")).toHaveLength(6);
    expect(within(group).getByRole("button", { name: /^Vocabulary/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(group).getByRole("button", { name: /^Lyrics/i })).toBeInTheDocument();
    expect(
      screen.getByText(/JSON-based vocabulary creation is coming next/i),
    ).toBeInTheDocument();
  });

  it("coerces invalid ?tab=bogus search parameter to Learning Resources", async () => {
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

    renderCreateApp("/create?tab=bogus");

    expect(await screen.findByRole("tab", { name: "Learning Resources" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Modules" })).toHaveAttribute("aria-selected", "false");
  });

  it("activates Modules tab when ?tab=modules is present", async () => {
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

    renderCreateApp("/create?tab=modules");

    expect(await screen.findByRole("tab", { name: "Modules" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("heading", { level: 3, name: "Module Builder" })).toBeInTheDocument();
  });

  it("switches tabs in URL search while preserving ?module=<id>", async () => {
    const user = userEvent.setup();
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])));

    const { history } = renderCreateApp("/create?tab=resources&module=MOD-A17C4E90B2D86F31");

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        "Linking to module: Cooking & Kitchen",
      );
    });

    await user.click(screen.getByRole("tab", { name: "Modules" }));
    await waitFor(() => {
      const params = new URLSearchParams(history.location.search);
      expect(params.get("tab")).toBe("modules");
      expect(params.get("module")).toBe("MOD-A17C4E90B2D86F31");
    });

    await user.click(screen.getByRole("tab", { name: "Learning Resources" }));
    await waitFor(() => {
      const params = new URLSearchParams(history.location.search);
      expect(params.get("tab")).toBe("resources");
      expect(params.get("module")).toBe("MOD-A17C4E90B2D86F31");
    });
  });

  it("resolves module title from /v1/modules and clears module link while preserving tab", async () => {
    const user = userEvent.setup();
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])));

    const { history } = renderCreateApp("/create?tab=resources&module=MOD-A17C4E90B2D86F31");

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        "Linking to module: Cooking & Kitchen",
      );
    });

    await user.click(screen.getByRole("button", { name: "Clear module link" }));

    await waitFor(() => {
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      const params = new URLSearchParams(history.location.search);
      expect(params.get("tab")).toBe("resources");
      expect(params.has("module")).toBe(false);
    });
  });

  it("acknowledges an unknown module ID cleanly without error", async () => {
    let modulesResolved = false;
    server.use(
      http.get("http://localhost:8000/v1/modules", () => {
        modulesResolved = true;
        return HttpResponse.json([COOKING_MODULE]);
      }),
    );

    renderCreateApp("/create?module=MOD-UNKNOWN99");

    await waitFor(() => {
      expect(modulesResolved).toBe(true);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Linking to module: MOD-UNKNOWN99");
    expect(screen.getByRole("button", { name: "Clear module link" })).toBeInTheDocument();
  });
});
