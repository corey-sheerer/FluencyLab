import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { App } from "@/App";
import { server } from "@/test/setup";

const cooking = {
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

const travel = {
  ...cooking,
  id: "MOD-B28D5FA01C3E7042",
  slug: "spanish-travel",
  cefr_level: null,
  title: "Travel & Transit",
  description: "Tickets, platforms, and station phrases.",
  visual_icon: "lucide:luggage",
  resources: [
    {
      id: "VOCAB-11AA22BB33CC44DD",
      resource_type: "vocabulary",
      title: "Travel Vocabulary",
    },
  ],
  updated_at: "2026-11-20T17:41:00Z",
};

function renderApp() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return render(<App />, { wrapper: Wrapper });
}

function expectTouchTarget(element: HTMLElement) {
  expect(element.className).toContain("min-h-11");
  expect(element.className).toContain("min-w-11");
}

describe("App navigation", () => {
  it("opens home, then searches compact catalog cards, then services", async () => {
    const user = userEvent.setup();
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([cooking, travel])));
    renderApp();

    expect(screen.getByRole("heading", { name: "FluencyLab" })).toBeInTheDocument();
    expectTouchTarget(screen.getByRole("button", { name: "Account" }));
    expectTouchTarget(screen.getByRole("button", { name: "Switch to dark theme" }));
    expect(await screen.findByRole("heading", { name: "Recent activity" })).toBeInTheDocument();
    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox", { name: "Search modules" })).not.toBeInTheDocument();

    const home = screen.getByRole("button", { name: "Home" });
    const catalog = screen.getByRole("button", { name: "Catalog" });
    const services = screen.getByRole("button", { name: "Services" });
    expectTouchTarget(home);
    expectTouchTarget(catalog);
    expectTouchTarget(services);
    expect(home).toHaveAttribute("aria-current", "page");

    await user.click(catalog);
    expect(catalog).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Catalog" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "FluencyLab" })).not.toBeInTheDocument();
    const grid = screen.getByRole("list");
    expect(grid).toHaveClass("grid-cols-2");

    const cookingCard = screen.getByRole("button", { name: "Open Cooking & Kitchen" });
    expect(screen.getByRole("button", { name: "Open Travel & Transit" })).toBeInTheDocument();
    expect(cookingCard.className).toContain("min-h-11");
    expect(screen.getByText("2 modules")).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search modules" }), "travel");
    expect(screen.queryByRole("button", { name: "Open Cooking & Kitchen" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Travel & Transit" })).toBeInTheDocument();
    expect(screen.getByText("1 module")).toBeInTheDocument();

    await user.clear(screen.getByRole("searchbox", { name: "Search modules" }));
    await user.click(screen.getByRole("button", { name: "Open Cooking & Kitchen" }));
    expect(screen.getByRole("heading", { name: "Cooking & Kitchen" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Resources" })).toBeInTheDocument();
    expect(screen.getByText("Cooking & Kitchen Vocabulary")).toBeInTheDocument();
    expect(screen.getByText("Vocabulary")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox", { name: "Search modules" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to catalog" }));
    expect(screen.getByRole("heading", { name: "Catalog" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search modules" })).toBeInTheDocument();

    await user.click(services);
    const lyrics = screen.getByRole("button", { name: /Lyrics/i });
    expectTouchTarget(lyrics);
    expectTouchTarget(screen.getByRole("button", { name: /Recipe/i }));
    expectTouchTarget(screen.getByRole("button", { name: /Short stories/i }));
    expect(screen.getByText("Coming soon")).toBeInTheDocument();

    await user.click(lyrics);
    expect(lyrics).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Lyrics will use the parsing service/i)).toBeInTheDocument();
  });
});
