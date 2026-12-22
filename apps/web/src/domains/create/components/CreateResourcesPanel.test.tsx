import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { CreateResourceOption } from "../types";
import { CreateResourcesPanel } from "./CreateResourcesPanel";

const RESOURCE_OPTIONS: readonly CreateResourceOption[] = [
  {
    resourceType: "vocabulary",
    label: "Vocabulary",
    icon: "lucide:library",
    summary: "Curated lexemes, disambiguated senses, examples, and audio.",
    badge: "Available",
    isPrimary: true,
    isAvailable: true,
    placeholderNote: "Vocabulary author editor will launch here first.",
    studyTools: [
      { id: "flashcards", label: "Flashcards", icon: "lucide:layers", ready: true },
    ],
  },
  {
    resourceType: "song",
    label: "Song",
    icon: "lucide:music",
    summary: "Line-by-line song lyrics with vocabulary highlights and cadence notes.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote: "Song authoring and line annotation tools are coming soon.",
    studyTools: [
      { id: "lyric-read", label: "Lyric Reader", icon: "lucide:music", ready: false },
    ],
  },
];

describe("CreateResourcesPanel", () => {
  it("delegates available options to renderAvailableOption while keeping unavailable options as toggle buttons", () => {
    const renderAvailableOption = vi.fn(({ option, moduleContext, className, children }) => {
      const moduleQuery = moduleContext ? `?module=${moduleContext.id}` : "";
      return (
        <a
          href={`/create/resources/${option.resourceType}${moduleQuery}`}
          className={className}
        >
          {children}
        </a>
      );
    });

    render(
      <CreateResourcesPanel
        resourceOptions={RESOURCE_OPTIONS}
        moduleContext={{ id: "MOD-1", title: "Travel Basics" }}
        renderAvailableOption={renderAvailableOption}
      />,
    );

    expect(renderAvailableOption).toHaveBeenCalledTimes(1);
    expect(renderAvailableOption).toHaveBeenCalledWith(
      expect.objectContaining({
        option: RESOURCE_OPTIONS[0],
        moduleContext: { id: "MOD-1", title: "Travel Basics" },
        className: expect.stringContaining("min-h-11"),
      }),
    );

    const group = screen.getByRole("group", { name: "Learning Resource types" });
    const vocabularyLink = within(group).getByRole("link", { name: /^Vocabulary/i });
    expect(vocabularyLink).toHaveAttribute("href", "/create/resources/vocabulary?module=MOD-1");

    const songButton = within(group).getByRole("button", { name: /^Song/i });
    expect(songButton).toHaveAttribute("aria-pressed", "false");
  });

  it("renders available options as toggle buttons when renderAvailableOption is omitted", () => {
    render(<CreateResourcesPanel resourceOptions={RESOURCE_OPTIONS} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    const group = screen.getByRole("group", { name: "Learning Resource types" });
    const vocabularyButton = within(group).getByRole("button", { name: /^Vocabulary/i });
    expect(vocabularyButton).toHaveAttribute("aria-pressed", "true");
    const songButton = within(group).getByRole("button", { name: /^Song/i });
    expect(songButton).toHaveAttribute("aria-pressed", "false");
  });

  it("updates the preview detail card on unavailable option click and invokes onClearModuleContext", async () => {
    const user = userEvent.setup();
    const onClearModuleContext = vi.fn();

    render(
      <CreateResourcesPanel
        resourceOptions={RESOURCE_OPTIONS}
        moduleContext={{ id: "MOD-1", title: "Travel Basics" }}
        onClearModuleContext={onClearModuleContext}
        renderAvailableOption={({ option, moduleContext, className, children }) => (
          <a
            href={`/create/resources/${option.resourceType}?module=${moduleContext?.id ?? ""}`}
            className={className}
          >
            {children}
          </a>
        )}
      />,
    );

    const group = screen.getByRole("group", { name: "Learning Resource types" });
    await user.click(within(group).getByRole("button", { name: /^Song/i }));

    expect(screen.getByRole("heading", { level: 3, name: "Song" })).toBeInTheDocument();
    expect(
      screen.getByText("Song authoring and line annotation tools are coming soon."),
    ).toBeInTheDocument();
    expect(within(group).getByRole("button", { name: /^Song/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Clear module link" }));
    expect(onClearModuleContext).toHaveBeenCalledTimes(1);
  });
});
