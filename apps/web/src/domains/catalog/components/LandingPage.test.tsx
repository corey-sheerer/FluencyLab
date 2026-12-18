import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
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

const cookingVocabulary = {
  schema_version: "1.0",
  id: "VOCAB-8DFE31A04C92B7E1",
  language: "es",
  resource_type: "vocabulary",
  visibility: "global",
  owner_user_id: null,
  curation_status: "approved",
  cefr_level: null,
  title: "Cooking & Kitchen Vocabulary",
  visual_icon: "lucide:library",
  updated_at: "2026-11-28T17:41:00Z",
  body: {
    items: [
    {
      lexeme_id: "LEX-CB03020A58183A7C",
      term: "olla",
      part_of_speech: "noun",
      senses: [
        {
          sense_id: "SENSE-599A4B48C2016407",
          context_tag: "cookware",
          translation: "pot",
          definition: "A deep pot used to boil, simmer, or stew food.",
          frequency: "common",
          visual_icon: "lucide:cooking-pot",
          seed_examples: [{ target: "Pon las papas en la olla.", english: "Put the potatoes in the pot." }],
        },
      ],
    },
    {
      lexeme_id: "LEX-4B6AD391A29C5C48",
      term: "aceite",
      part_of_speech: "noun",
      senses: [
        {
          sense_id: "SENSE-9EA0B1568200A726",
          context_tag: "ingredient",
          translation: "oil",
          definition: "Oil used for cooking.",
          frequency: "common",
          visual_icon: "lucide:droplet",
          seed_examples: [],
        },
      ],
    },
    {
      lexeme_id: "LEX-880AA952E1E37695",
      term: "mezclar",
      part_of_speech: "verb",
      senses: [
        {
          sense_id: "SENSE-07A890523AFEA4F5",
          context_tag: "food_prep",
          translation: "to mix",
          definition: "To combine ingredients.",
          frequency: "common",
          visual_icon: "lucide:blend",
          seed_examples: [],
        },
      ],
    },
    ],
  },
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
  return render(<App history={createMemoryHistory({ initialEntries: ["/"] })} />, { wrapper: Wrapper });
}

function expectTouchTarget(element: HTMLElement) {
  expect(element.className).toContain("min-h-11");
  expect(element.className).toContain("min-w-11");
}

describe("App navigation", () => {
  it("opens home, then searches compact catalog cards, then services", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([cooking, travel])),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => HttpResponse.json(cookingVocabulary)),
    );
    renderApp();

    expect(await screen.findByRole("heading", { name: "FluencyLab" })).toBeInTheDocument();
    expectTouchTarget(screen.getByRole("button", { name: "Account" }));
    expectTouchTarget(screen.getByRole("button", { name: "Switch to dark theme" }));
    expect(await screen.findByRole("heading", { name: "Recent activity" })).toBeInTheDocument();
    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox", { name: "Search modules" })).not.toBeInTheDocument();

    const home = screen.getByRole("link", { name: "Home" });
    const catalog = screen.getByRole("link", { name: "Catalog" });
    const services = screen.getByRole("link", { name: "Services" });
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

    const flashcards = screen.getByRole("button", { name: "Open Flashcards" });
    const story = screen.getByRole("button", { name: "Open Story" });
    expectTouchTarget(flashcards);
    expectTouchTarget(story);
    await user.click(flashcards);
    expect(await screen.findByRole("heading", { name: "Flashcards" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cooking & Kitchen Vocabulary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Normal/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Speak/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Write/i })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Present" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to module" }));
    expect(screen.getByRole("heading", { name: "Resources" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open Story" }));
    expect(screen.getByText("Story is planned for later.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cooking & Kitchen Vocabulary" })).not.toBeInTheDocument();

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

  it("shows only the study options defined for that resource type", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () =>
        HttpResponse.json([
          {
            ...cooking,
            resources: [
              ...cooking.resources,
              {
                id: "RECIPE-01",
                resource_type: "recipe",
                title: "Tortilla de patatas",
              },
            ],
          },
        ]),
      ),
    );
    renderApp();

    await user.click(await screen.findByRole("link", { name: "Catalog" }));
    await user.click(screen.getByRole("button", { name: "Open Cooking & Kitchen" }));

    expect(screen.getByRole("button", { name: /Flashcards/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Story/i })).toBeInTheDocument();
    expect(screen.getByText("Tortilla de patatas")).toBeInTheDocument();
    expect(screen.getByText("No study options are defined for this resource yet.")).toBeInTheDocument();
  });

  it("opens the same flashcard setup from any module and studies the chosen verbs", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([cooking, travel])),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => HttpResponse.json(cookingVocabulary)),
    );
    renderApp();

    await user.click(await screen.findByRole("link", { name: "Catalog" }));
    await user.click(screen.getByRole("button", { name: "Open Travel & Transit" }));
    await user.click(screen.getByRole("button", { name: "Open Flashcards" }));
    expect(await screen.findByRole("heading", { name: "Cooking & Kitchen Vocabulary" })).toBeInTheDocument();
    expect(screen.getByText("3 words: 2 nouns, 1 verb")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to module" }));
    await user.click(screen.getByRole("button", { name: "Back to catalog" }));

    await user.click(screen.getByRole("button", { name: "Open Cooking & Kitchen" }));
    await user.click(screen.getByRole("button", { name: "Open Flashcards" }));
    expect(await screen.findByRole("checkbox", { name: /Verbs only/i })).not.toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: /Verbs only/i }));
    expect(screen.queryByRole("checkbox", { name: "Present" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /Conjugate verbs/i }));
    expect(screen.getByRole("checkbox", { name: "Present" })).toBeChecked();
    expect(screen.getByRole("button", { name: "tú" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "él / ella" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /On the back/i }));
    await user.click(screen.getByRole("button", { name: /Write/i }));
    await user.click(screen.getByRole("button", { name: "Start" }));

    expect(screen.getByRole("heading", { name: "to mix" })).toBeInTheDocument();
    expect(screen.getByText("tú · Present")).toBeInTheDocument();
    expect(screen.queryByText("mezclas")).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Answer" }), "mezclas");
    await user.keyboard("{Enter}");
    expect(screen.getByText("mezclas")).toBeInTheDocument();
    expect(screen.getAllByText("to mix").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Next card" })).toBeDisabled();
  });
});
