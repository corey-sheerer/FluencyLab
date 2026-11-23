import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { LandingPage } from "@/domains/catalog/components/LandingPage";

function expectTouchTarget(element: HTMLElement) {
  expect(element).toHaveClass("min-h-11");
  expect(element).toHaveClass("min-w-11");
}

describe("LandingPage", () => {
  it("selects a module and an object type from 44px targets", async () => {
    const user = userEvent.setup();
    render(<LandingPage />);

    const cooking = screen.getByRole("button", { name: /Cooking & Kitchen Essentials/i });
    const travel = screen.getByRole("button", { name: /Travel & Transit/i });
    expectTouchTarget(cooking);
    expectTouchTarget(travel);
    expect(screen.getByText("A2")).toBeInTheDocument();
    expect(screen.getByText("Coming Soon")).toBeInTheDocument();
    expect(cooking.querySelector("[data-icon='fluent-emoji-flat:shallow-pan-of-food']")).not.toBeNull();

    const objectTypes = ["Vocabulary", "Recipes", "Song Lyrics", "Exercises"] as const;
    const objectTypeButtons = objectTypes.map((label) => screen.getByRole("button", { name: new RegExp(label, "i") }));
    for (const button of objectTypeButtons) {
      expectTouchTarget(button);
    }

    const grid = screen.getByRole("region", { name: "Browse by object type" }).querySelector("div");
    expect(grid).toHaveClass("grid-cols-2");
    expect(grid).toHaveClass("md:grid-cols-4");

    await user.click(cooking);
    expect(cooking).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Cooking & Kitchen Essentials");
    expect(screen.getByRole("status")).toHaveTextContent("No object type selected");

    const recipes = screen.getByRole("button", { name: /Recipes/i });
    await user.click(recipes);
    expect(recipes).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Recipes");
  });
});
