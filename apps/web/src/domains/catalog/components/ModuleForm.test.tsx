import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ModuleForm } from "@/domains/catalog/components/ModuleForm";
import { CURATED_CATALOG_ICONS, DEFAULT_VISIBLE_ICON_COUNT } from "@/domains/catalog/catalogIcons";
import { ApiRequestError } from "@/lib/http/errors";

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("ModuleForm", () => {
  it("renders a level-3 heading by default and supports an explicit headingLevel='h2'", () => {
    const { rerender } = render(
      <ModuleForm onSubmit={vi.fn()} onCancel={vi.fn()} heading="Create a personal module" />,
    );

    expect(
      screen.getByRole("heading", { level: 3, name: "Create a personal module" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();

    rerender(
      <ModuleForm
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        heading="Create a personal module"
        headingLevel="h2"
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Create a personal module" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
  });

  it("validates blank and whitespace-only title and description without truncating inputs", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ModuleForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    const titleInput = screen.getByLabelText("Title");
    const descriptionInput = screen.getByLabelText("Description");

    expect(titleInput).not.toHaveAttribute("maxlength");
    expect(descriptionInput).not.toHaveAttribute("maxlength");

    await user.type(titleInput, "   ");
    await user.type(descriptionInput, " \n\t ");
    await user.click(screen.getByRole("button", { name: "Create module" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(titleInput).toHaveAttribute("aria-invalid", "true");
    expect(descriptionInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Title is required.")).toHaveAttribute("role", "alert");
    expect(screen.getByText("Description is required.")).toHaveAttribute("role", "alert");
  });

  it("validates Unicode code-point limits for title (> 80) and description (> 280) including multi-byte emoji", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ModuleForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    const titleInput = screen.getByLabelText("Title");
    const descriptionInput = screen.getByLabelText("Description");

    await user.click(titleInput);
    await user.paste("🌮".repeat(81));
    await user.click(descriptionInput);
    await user.paste("🌶️".repeat(281));
    await user.click(screen.getByRole("button", { name: "Create module" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Title must be 80 characters or fewer.")).toBeInTheDocument();
    expect(screen.getByText("Description must be 280 characters or fewer.")).toBeInTheDocument();

    await user.clear(titleInput);
    await user.click(titleInput);
    await user.paste("🌮".repeat(80));
    await user.clear(descriptionInput);
    await user.click(descriptionInput);
    await user.paste("🌶".repeat(280));
    await user.click(screen.getByRole("button", { name: "Create module" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      title: "🌮".repeat(80),
      description: "🌶".repeat(280),
      language: "es",
      cefr_level: null,
      visual_icon: "lucide:book-open",
    });
  });

  it("shows the description counter only above 220 code points and styles it destructive above 280", async () => {
    const user = userEvent.setup();
    render(<ModuleForm onSubmit={vi.fn()} onCancel={vi.fn()} />);

    const descriptionInput = screen.getByLabelText("Description");

    await user.click(descriptionInput);
    await user.paste("a".repeat(220));
    expect(screen.queryByText("220 / 280")).not.toBeInTheDocument();

    await user.type(descriptionInput, "b");
    const warningCounter = screen.getByText("221 / 280");
    expect(warningCounter).toBeInTheDocument();
    expect(warningCounter).toHaveClass("text-muted-foreground");
    expect(warningCounter).not.toHaveClass("text-destructive");

    await user.paste("c".repeat(60));
    const overLimitCounter = screen.getByText("281 / 280");
    expect(overLimitCounter).toBeInTheDocument();
    expect(overLimitCounter).toHaveClass("text-destructive");
  });

  it("supports selecting a CEFR level pill and resetting back to None", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ModuleForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    const levelGroup = screen.getByRole("group", { name: "Level (optional)" });
    const nonePill = within(levelGroup).getByRole("button", { name: "None" });
    const b1Pill = within(levelGroup).getByRole("button", { name: "B1" });

    expect(nonePill).toHaveAttribute("aria-pressed", "true");
    expect(b1Pill).toHaveAttribute("aria-pressed", "false");

    await user.type(screen.getByLabelText("Title"), "Oaxaca Street Food");
    await user.type(screen.getByLabelText("Description"), "Tacos, salsas, and ordering phrases.");
    await user.click(b1Pill);

    expect(b1Pill).toHaveAttribute("aria-pressed", "true");
    expect(nonePill).toHaveAttribute("aria-pressed", "false");

    await user.click(screen.getByRole("button", { name: "Create module" }));
    expect(onSubmit).toHaveBeenLastCalledWith({
      title: "Oaxaca Street Food",
      description: "Tacos, salsas, and ordering phrases.",
      language: "es",
      cefr_level: "B1",
      visual_icon: "lucide:book-open",
    });

    await user.click(nonePill);
    expect(nonePill).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Create module" }));
    expect(onSubmit).toHaveBeenLastCalledWith({
      title: "Oaxaca Street Food",
      description: "Tacos, salsas, and ordering phrases.",
      language: "es",
      cefr_level: null,
      visual_icon: "lucide:book-open",
    });
  });

  it("renders 20 icons initially, expands to 44, collapses, never exposes raw lucide slugs, and submits selected icon", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ModuleForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    const iconGroup = screen.getByRole("group", { name: "Icon" });
    const initialTiles = within(iconGroup)
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-pressed"));
    expect(initialTiles).toHaveLength(DEFAULT_VISIBLE_ICON_COUNT);

    const toggleButton = within(iconGroup).getByRole("button", { name: "Show more icons" });
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");

    await user.click(toggleButton);

    const expandedTiles = within(iconGroup)
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-pressed"));
    expect(expandedTiles).toHaveLength(CURATED_CATALOG_ICONS.length);
    expect(within(iconGroup).getByRole("button", { name: "Show fewer icons" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    for (const tile of expandedTiles) {
      const label = tile.getAttribute("aria-label") ?? "";
      expect(label).not.toMatch(/lucide:/i);
      expect(tile.textContent ?? "").not.toMatch(/lucide:/i);
    }

    const flameTile = within(iconGroup).getByRole("button", { name: "Flame" });
    await user.click(flameTile);
    expect(flameTile).toHaveAttribute("aria-pressed", "true");

    await user.click(within(iconGroup).getByRole("button", { name: "Show fewer icons" }));
    const collapsedTiles = within(iconGroup)
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-pressed"));
    expect(collapsedTiles).toHaveLength(DEFAULT_VISIBLE_ICON_COUNT);

    await user.type(screen.getByLabelText("Title"), "Spicy Salsas");
    await user.type(screen.getByLabelText("Description"), "Chiles and heat levels.");
    await user.click(screen.getByRole("button", { name: "Create module" }));

    expect(onSubmit).toHaveBeenCalledWith({
      title: "Spicy Salsas",
      description: "Chiles and heat levels.",
      language: "es",
      cefr_level: null,
      visual_icon: "lucide:flame",
    });
  });

  it("initializes the icon picker expanded when initialValues selects an icon beyond the default 20", () => {
    render(
      <ModuleForm
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        initialValues={{ visual_icon: "lucide:flame" }}
      />,
    );

    const iconGroup = screen.getByRole("group", { name: "Icon" });
    expect(within(iconGroup).getByRole("button", { name: "Show fewer icons" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(iconGroup).getByRole("button", { name: "Flame" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows the privacy and Spanish language summary line and enforces duplicate-submit guard while pending", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<void>();
    const onSubmit = vi.fn(() => deferred.promise);

    render(<ModuleForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    expect(screen.getByText("Saved privately to My Library · Spanish (es)")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Title"), "  Market Day  ");
    await user.type(screen.getByLabelText("Description"), "  Produce and bargaining.  ");

    const submitButton = screen.getByRole("button", { name: "Create module" });
    await user.click(submitButton);
    await user.click(screen.getByRole("button", { name: "Creating…" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      title: "Market Day",
      description: "Produce and bargaining.",
      language: "es",
      cefr_level: null,
      visual_icon: "lucide:book-open",
    });
    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();

    deferred.resolve();
    expect(await screen.findByRole("button", { name: "Create module" })).toBeEnabled();
  });

  it("maps RFC 7807 422 fieldErrors inline, preserves inputs, and clears each error once edited", async () => {
    const user = userEvent.setup();
    const serverError = new ApiRequestError({
      status: 422,
      title: "Validation failed",
      detail: "Please fix the highlighted fields.",
      error_code: "validation_error",
      errors: {
        title: "Title is already used.",
        description: "Description cannot be generic.",
        cefr_level: "Level is invalid for this track.",
        visual_icon: "Selected icon is not supported.",
      },
    });

    const { rerender } = render(
      <ModuleForm onSubmit={vi.fn()} onCancel={vi.fn()} submitError={undefined} />,
    );

    const titleInput = screen.getByLabelText("Title");
    const descriptionInput = screen.getByLabelText("Description");
    await user.type(titleInput, "Oaxaca Street Food");
    await user.type(descriptionInput, "Street snacks and drinks.");

    rerender(<ModuleForm onSubmit={vi.fn()} onCancel={vi.fn()} submitError={serverError} />);

    expect(titleInput).toHaveValue("Oaxaca Street Food");
    expect(descriptionInput).toHaveValue("Street snacks and drinks.");
    expect(screen.getByText("Title is already used.")).toHaveAttribute("role", "alert");
    expect(screen.getByText("Description cannot be generic.")).toHaveAttribute("role", "alert");
    expect(screen.getByText("Level is invalid for this track.")).toHaveAttribute("role", "alert");
    expect(screen.getByText("Selected icon is not supported.")).toHaveAttribute("role", "alert");

    await user.type(titleInput, " II");
    expect(screen.queryByText("Title is already used.")).not.toBeInTheDocument();
    expect(screen.getByText("Description cannot be generic.")).toBeInTheDocument();

    await user.type(descriptionInput, " More details.");
    expect(screen.queryByText("Description cannot be generic.")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "A2" }));
    expect(screen.queryByText("Level is invalid for this track.")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Coffee cup" }));
    expect(screen.queryByText("Selected icon is not supported.")).not.toBeInTheDocument();
  });

  it("renders a form-level alert for 500 errors, unmapped 422 field errors, and unknown errors", () => {
    const server500 = new ApiRequestError({
      status: 500,
      title: "Internal Server Error",
      detail: "Unable to save module right now.",
      error_code: "internal_error",
    });
    const { rerender } = render(
      <ModuleForm onSubmit={vi.fn()} onCancel={vi.fn()} submitError={server500} />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Unable to save module right now.");

    const unmapped422 = new ApiRequestError({
      status: 422,
      title: "Validation failed",
      detail: "Module payload rejected.",
      error_code: "validation_error",
      errors: {
        body: "Unknown body field is not allowed.",
      },
    });
    rerender(<ModuleForm onSubmit={vi.fn()} onCancel={vi.fn()} submitError={unmapped422} />);

    const unmappedAlert = screen.getByRole("alert");
    expect(unmappedAlert).toHaveTextContent("Module payload rejected.");
    expect(unmappedAlert).toHaveTextContent("Unknown body field is not allowed.");

    rerender(
      <ModuleForm onSubmit={vi.fn()} onCancel={vi.fn()} submitError={new Error("Socket hang up")} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't save your module right now. Please try again.",
    );
  });

  it("invokes onCancel when Cancel is clicked and enforces minimum touch-target classes", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(<ModuleForm onSubmit={vi.fn()} onCancel={onCancel} />);

    const titleInput = screen.getByLabelText("Title");
    const cancelButton = screen.getByRole("button", { name: "Cancel" });
    const submitButton = screen.getByRole("button", { name: "Create module" });
    const cefrPill = screen.getByRole("button", { name: "A1" });
    const iconTile = screen.getByRole("button", { name: "Open book" });
    const iconToggle = screen.getByRole("button", { name: "Show more icons" });

    expect(titleInput).toHaveClass("min-h-11", "text-base");
    expect(screen.getByLabelText("Description")).toHaveClass("min-h-24", "text-base");
    expect(cefrPill).toHaveClass("min-h-11", "min-w-11");
    expect(iconTile).toHaveClass("min-h-11", "min-w-11");
    expect(iconToggle).toHaveClass("min-h-11");
    expect(cancelButton).toHaveClass("min-h-11");
    expect(submitButton).toHaveClass("min-h-12");

    await user.click(cancelButton);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("filters icons by keyword, keeps selected extra icon visible after clearing search, and submits it", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ModuleForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    const iconGroup = screen.getByRole("group", { name: "Icon" });
    const searchInput = within(iconGroup).getByRole("searchbox", { name: "Search icons" });
    expect(searchInput).toHaveClass("min-h-11", "text-base");

    await user.type(searchInput, "dog");

    expect(within(iconGroup).queryByRole("button", { name: "Show more icons" })).not.toBeInTheDocument();
    const dogTile = within(iconGroup).getByRole("button", { name: "Dog" });
    await user.click(dogTile);

    const clearButton = within(iconGroup).getByRole("button", { name: "Clear icon search" });
    expect(clearButton).toHaveClass("min-h-11", "min-w-11");
    await user.click(clearButton);

    expect(searchInput).toHaveValue("");
    expect(within(iconGroup).getByRole("button", { name: "Show more icons" })).toBeInTheDocument();
    expect(within(iconGroup).getByRole("button", { name: "Dog" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.type(screen.getByLabelText("Title"), "Mascotas");
    await user.type(screen.getByLabelText("Description"), "Vocabulario de perros y gatos.");
    await user.click(screen.getByRole("button", { name: "Create module" }));

    expect(onSubmit).toHaveBeenCalledWith({
      title: "Mascotas",
      description: "Vocabulario de perros y gatos.",
      language: "es",
      cefr_level: null,
      visual_icon: "lucide:dog",
    });
  });

  it("surfaces pet and animal icons when searching for 'pet'", async () => {
    const user = userEvent.setup();
    render(<ModuleForm onSubmit={vi.fn()} onCancel={vi.fn()} />);

    const iconGroup = screen.getByRole("group", { name: "Icon" });
    const searchInput = within(iconGroup).getByRole("searchbox", { name: "Search icons" });

    await user.type(searchInput, "pet");

    expect(within(iconGroup).getByRole("button", { name: "Dog" })).toBeInTheDocument();
    expect(within(iconGroup).getByRole("button", { name: "Cat" })).toBeInTheDocument();
    expect(within(iconGroup).getByRole("button", { name: "Paw print" })).toBeInTheDocument();
    expect(within(iconGroup).queryByRole("button", { name: "Laptop" })).not.toBeInTheDocument();
  });

  it("shows a calm empty state for unmatched searches and restores default icons on Clear search", async () => {
    const user = userEvent.setup();
    render(<ModuleForm onSubmit={vi.fn()} onCancel={vi.fn()} />);

    const iconGroup = screen.getByRole("group", { name: "Icon" });
    const searchInput = within(iconGroup).getByRole("searchbox", { name: "Search icons" });

    await user.type(searchInput, "zzzzz");

    expect(
      within(iconGroup).getByText('No icons match "zzzzz". Try pets, food, travel, or music.'),
    ).toBeInTheDocument();

    const emptyClearButton = within(iconGroup).getByRole("button", { name: "Clear search" });
    expect(emptyClearButton).toHaveClass("min-h-11");
    await user.click(emptyClearButton);

    expect(searchInput).toHaveValue("");
    const restoredTiles = within(iconGroup)
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-pressed"));
    expect(restoredTiles).toHaveLength(DEFAULT_VISIBLE_ICON_COUNT);
  });

  it("does not submit the form when pressing Enter inside the icon search input", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ModuleForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    await user.type(screen.getByLabelText("Title"), "Mascotas");
    await user.type(screen.getByLabelText("Description"), "Vocabulario de perros.");

    const iconGroup = screen.getByRole("group", { name: "Icon" });
    const searchInput = within(iconGroup).getByRole("searchbox", { name: "Search icons" });
    await user.type(searchInput, "dog{Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("supports variant='plain', showHeading={false}, showPrivacyHint={false}, and resourcesSlot", () => {
    const { container, rerender } = render(
      <ModuleForm
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        variant="plain"
        showHeading={false}
        showPrivacyHint={false}
        resourcesSlot={<div>Linked resources slot</div>}
      />,
    );

    expect(container.querySelector('[data-slot="card"]')).not.toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Saved privately to My Library · Spanish (es)"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Linked resources slot")).toBeInTheDocument();

    rerender(
      <ModuleForm
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        variant="card"
        showHeading
        showPrivacyHint
      />,
    );

    expect(container.querySelector('[data-slot="card"]')).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Create a module" })).toBeInTheDocument();
    expect(screen.getByText("Saved privately to My Library · Spanish (es)")).toBeInTheDocument();
  });
});
