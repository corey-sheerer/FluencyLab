import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_VISIBLE_ICON_COUNT } from "@/domains/catalog/catalogIcons";
import { CatalogIconPicker } from "@/domains/catalog/components/CatalogIconPicker";

describe("CatalogIconPicker", () => {
  it.each([
    {
      icon: "lucide:anchor" as const,
      expectedLabel: "Anchor",
    },
    {
      icon: "fluent-emoji-flat:shallow-pan-of-food" as const,
      expectedLabel: "Shallow pan of food",
    },
  ])(
    "pins custom non-preset icon $icon first, marks it selected, and never exposes raw prefix slugs",
    ({ icon, expectedLabel }) => {
      render(<CatalogIconPicker value={icon} onChange={vi.fn()} />);

      const group = screen.getByRole("group", { name: "Icon" });
      const tiles = within(group)
        .getAllByRole("button")
        .filter((button) => button.hasAttribute("aria-pressed"));

      expect(tiles).toHaveLength(DEFAULT_VISIBLE_ICON_COUNT + 1);
      expect(tiles[0]).toHaveAttribute("aria-label", expectedLabel);
      expect(tiles[0]).toHaveAttribute("aria-pressed", "true");

      for (const tile of tiles) {
        const label = tile.getAttribute("aria-label") ?? "";
        expect(label).not.toMatch(/^(lucide|tabler|fluent-emoji-flat|noto|phosphor):/i);
        expect(tile.textContent ?? "").not.toMatch(
          /(lucide|tabler|fluent-emoji-flat|noto|phosphor):/i,
        );
      }
    },
  );

  it("supports default and overridden legend and placeholder props", () => {
    const { rerender } = render(<CatalogIconPicker value="lucide:book-open" onChange={vi.fn()} />);

    expect(screen.getByRole("group", { name: "Icon" })).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("Search icons (e.g. pets, food, travel)"),
    ).toBeInTheDocument();

    rerender(
      <CatalogIconPicker
        value="lucide:book-open"
        onChange={vi.fn()}
        legend="Resource icon"
        placeholder="Search resource icons"
      />,
    );

    expect(screen.getByRole("group", { name: "Resource icon" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search resource icons")).toBeInTheDocument();
  });

  it("surfaces Airplane and Luggage when searching 'Airport & Travel' and calls onChange on click", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<CatalogIconPicker value="lucide:book-open" onChange={onChange} />);

    const searchInput = screen.getByRole("searchbox", { name: "Search icons" });
    await user.type(searchInput, "Airport & Travel");

    const airplaneTile = screen.getByRole("button", { name: "Airplane" });
    const luggageTile = screen.getByRole("button", { name: "Luggage" });
    expect(airplaneTile).toBeInTheDocument();
    expect(luggageTile).toBeInTheDocument();

    await user.click(luggageTile);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("lucide:luggage");
  });

  it("does not submit a parent form when pressing Enter inside the search input", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: React.FormEvent<HTMLFormElement>) => event.preventDefault());

    render(
      <form onSubmit={onSubmit}>
        <CatalogIconPicker value="lucide:book-open" onChange={vi.fn()} />
        <button type="submit">Save</button>
      </form>,
    );

    const searchInput = screen.getByRole("searchbox", { name: "Search icons" });
    await user.type(searchInput, "travel{Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("propagates disabled state and renders inline role='alert' error with errorId", () => {
    render(
      <CatalogIconPicker
        value="lucide:book-open"
        onChange={vi.fn()}
        disabled
        error="Selected icon is invalid."
        errorId="custom-icon-error"
      />,
    );

    const group = screen.getByRole("group", { name: "Icon" });
    expect(group).toHaveAttribute("aria-invalid", "true");
    expect(group).toHaveAttribute("aria-describedby", "custom-icon-error");

    expect(screen.getByRole("searchbox", { name: "Search icons" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Show more icons" })).toBeDisabled();

    const tiles = within(group)
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-pressed"));
    for (const tile of tiles) {
      expect(tile).toBeDisabled();
    }

    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("id", "custom-icon-error");
    expect(alert).toHaveTextContent("Selected icon is invalid.");
  });
});
