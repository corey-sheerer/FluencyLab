import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { CreateResourceOption } from "../types";
import { CreatePage } from "./CreatePage";

const CANONICAL_RESOURCE_OPTIONS: readonly CreateResourceOption[] = [
  {
    resourceType: "vocabulary",
    label: "Vocabulary",
    icon: "lucide:library",
    summary: "Curated lexemes, disambiguated senses, examples, and audio.",
    badge: "First up",
    isPrimary: true,
    isAvailable: true,
    placeholderNote: "Vocabulary author editor will launch here first.",
    studyTools: [
      { id: "flashcards", label: "Flashcards", icon: "lucide:layers", ready: true },
      { id: "spaced-recall", label: "Spaced Recall", icon: "lucide:sparkles", ready: false },
    ],
  },
  {
    resourceType: "song",
    label: "Lyrics",
    icon: "lucide:music",
    summary: "Line-by-line song lyrics with vocabulary highlights and cadence notes.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote: "Lyrics authoring and line annotation tools are coming soon.",
    studyTools: [
      { id: "lyric-read", label: "Lyric Reader", icon: "lucide:music", ready: false },
      { id: "flashcards", label: "Flashcards", icon: "lucide:layers", ready: true },
    ],
  },
  {
    resourceType: "recipe",
    label: "Recipe",
    icon: "lucide:cooking-pot",
    summary: "Step-by-step culinary instructions paired with kitchen vocabulary.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote: "Recipe builder with ingredient lexeme linking is coming soon.",
    studyTools: [
      { id: "guided-steps", label: "Guided Steps", icon: "lucide:cooking-pot", ready: false },
    ],
  },
  {
    resourceType: "story",
    label: "Short story",
    icon: "lucide:book-open",
    summary: "Graded narrative passages with inline sense glosses.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote: "Short story passage editor is coming soon.",
    studyTools: [
      { id: "reader", label: "Parallel Reader", icon: "lucide:book-open", ready: false },
    ],
  },
  {
    resourceType: "lesson",
    label: "Lesson",
    icon: "lucide:graduation-cap",
    summary: "Structured grammar and usage notes with worked examples.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote: "Lesson section composer is coming soon.",
    studyTools: [
      { id: "walkthrough", label: "Guided Lesson", icon: "lucide:graduation-cap", ready: false },
    ],
  },
  {
    resourceType: "exercise_set",
    label: "Exercises",
    icon: "lucide:list-checks",
    summary: "Targeted drills for conjugation, recall, and sentence building.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote: "Exercise set authoring is coming soon.",
    studyTools: [
      { id: "drill-runner", label: "Drill Runner", icon: "lucide:list-checks", ready: false },
    ],
  },
];

describe("CreatePage", () => {
  it("renders the Module vs Learning Resource hierarchy explainer and valid heading hierarchy", () => {
    render(
      <CreatePage
        activeTab="resources"
        onTabChange={vi.fn()}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
      />,
    );

    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Create" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Module" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Learning Resource" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Vocabulary" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 4, name: "Study tools unlocked" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Your creations" })).toBeInTheDocument();
    expect(screen.getByText(/never duplicate resource content/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Create one standalone or attach it to one or more Modules/i),
    ).toBeInTheDocument();
  });

  it("renders all 6 resource cards with Vocabulary selected by default and switches detail on click", async () => {
    const user = userEvent.setup();
    render(
      <CreatePage
        activeTab="resources"
        onTabChange={vi.fn()}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
      />,
    );

    const group = screen.getByRole("group", { name: "Learning Resource types" });
    const resourceButtons = within(group).getAllByRole("button");
    expect(resourceButtons).toHaveLength(6);

    const vocabButton = within(group).getByRole("button", { name: /^Vocabulary/i });
    const lyricsButton = within(group).getByRole("button", { name: /^Lyrics/i });

    expect(vocabButton).toHaveAttribute("aria-pressed", "true");
    expect(lyricsButton).toHaveAttribute("aria-pressed", "false");

    const detailRegion = screen.getByRole("region", { name: "Vocabulary" });
    expect(within(detailRegion).getByText("Flashcards")).toBeInTheDocument();
    expect(within(detailRegion).getByText("Ready")).toBeInTheDocument();
    expect(
      within(detailRegion).getByText("Vocabulary author editor will launch here first."),
    ).toBeInTheDocument();

    await user.click(lyricsButton);

    expect(vocabButton).toHaveAttribute("aria-pressed", "false");
    expect(lyricsButton).toHaveAttribute("aria-pressed", "true");

    const updatedDetail = screen.getByRole("region", { name: "Lyrics" });
    expect(within(updatedDetail).getByText("Lyric Reader")).toBeInTheDocument();
    expect(
      within(updatedDetail).getByText(
        "Lyrics authoring and line annotation tools are coming soon.",
      ),
    ).toBeInTheDocument();
  });

  it("calls onTabChange('modules') and renders read-only module scaffold when activeTab is modules", async () => {
    const user = userEvent.setup();
    const onTabChange = vi.fn();

    const { rerender, container } = render(
      <CreatePage
        activeTab="resources"
        onTabChange={onTabChange}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
      />,
    );

    await user.click(screen.getByRole("tab", { name: "Modules" }));
    expect(onTabChange).toHaveBeenCalledWith("modules");

    rerender(
      <CreatePage
        activeTab="modules"
        onTabChange={onTabChange}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
      />,
    );

    expect(screen.getByText(/Creating a Module is optional/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Module Builder" })).toBeInTheDocument();
    expect(screen.getByText("Title")).toBeInTheDocument();
    expect(screen.getByText("Description")).toBeInTheDocument();
    expect(screen.getByText("Target Language")).toBeInTheDocument();
    expect(screen.getByText("CEFR Level")).toBeInTheDocument();
    expect(screen.getByText("Icon")).toBeInTheDocument();
    expect(screen.getByText("Attached Learning Resources")).toBeInTheDocument();
    expect(container.querySelectorAll("input, textarea, select")).toHaveLength(0);
  });

  it("renders module context banner with title or ID fallback and clears on click", async () => {
    const user = userEvent.setup();
    const onClearModuleContext = vi.fn();

    const { rerender } = render(
      <CreatePage
        activeTab="resources"
        onTabChange={vi.fn()}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
        moduleContext={{ id: "MOD-123", title: "Cooking & Kitchen" }}
        onClearModuleContext={onClearModuleContext}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Linking to module: Cooking & Kitchen");

    const clearButton = screen.getByRole("button", { name: "Clear module link" });
    await user.click(clearButton);
    expect(onClearModuleContext).toHaveBeenCalledTimes(1);

    rerender(
      <CreatePage
        activeTab="resources"
        onTabChange={vi.fn()}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
        moduleContext={{ id: "MOD-999" }}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Linking to module: MOD-999");
    expect(screen.queryByRole("button", { name: "Clear module link" })).not.toBeInTheDocument();
  });

  it("supports custom slot props for resourceDetailSlot, resourcesSlot, modulesSlot, and creationsSlot", async () => {
    const user = userEvent.setup();
    const resourceDetailSlot = vi.fn(({ selectedResource, moduleContext }) => (
      <div data-testid="custom-detail-slot">
        {selectedResource.resourceType}:{moduleContext?.id ?? "standalone"}
      </div>
    ));

    const { rerender } = render(
      <CreatePage
        activeTab="resources"
        onTabChange={vi.fn()}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
        moduleContext={{ id: "MOD-42", title: "Kitchen" }}
        resourceDetailSlot={resourceDetailSlot}
        creationsSlot={<div>Custom creations list</div>}
      />,
    );

    expect(screen.getByTestId("custom-detail-slot")).toHaveTextContent("vocabulary:MOD-42");
    expect(screen.getByText("Custom creations list")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Recipe/i }));
    expect(screen.getByTestId("custom-detail-slot")).toHaveTextContent("recipe:MOD-42");

    rerender(
      <CreatePage
        activeTab="resources"
        onTabChange={vi.fn()}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
        resourcesSlot={<div>Custom resources slot</div>}
      />,
    );

    expect(screen.getByText("Custom resources slot")).toBeInTheDocument();

    rerender(
      <CreatePage
        activeTab="modules"
        onTabChange={vi.fn()}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
        modulesSlot={<div>Custom modules slot</div>}
      />,
    );

    expect(screen.getByText("Custom modules slot")).toBeInTheDocument();
  });

  it("enforces min-h-11 touch targets on tab triggers, resource cards, and min-w-11 on clear button", () => {
    render(
      <CreatePage
        activeTab="resources"
        onTabChange={vi.fn()}
        resourceOptions={CANONICAL_RESOURCE_OPTIONS}
        moduleContext={{ id: "MOD-1", title: "Basics" }}
        onClearModuleContext={vi.fn()}
      />,
    );

    for (const tab of screen.getAllByRole("tab")) {
      expect(tab).toHaveClass("min-h-11");
    }

    const group = screen.getByRole("group", { name: "Learning Resource types" });
    for (const card of within(group).getAllByRole("button")) {
      expect(card).toHaveClass("min-h-11");
    }

    expect(screen.getByRole("button", { name: "Clear module link" })).toHaveClass(
      "min-h-11",
      "min-w-11",
    );
  });
});
