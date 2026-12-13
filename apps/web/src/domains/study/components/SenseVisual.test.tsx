import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SenseVisual } from "@/domains/study/components/SenseVisual";
import type { StudyVisualAsset } from "@/domains/study/studySense";

const asset: StudyVisualAsset = {
  path: "senses/editorial-v1/noun-fork-9c41e8a2.webp",
  conceptKey: "noun:fork",
  alt: "A single silver metal fork",
  styleVersion: "editorial-v1",
};

const base = "https://media.test";

describe("SenseVisual", () => {
  it("renders the illustration when the asset URL resolves", () => {
    const { container } = render(<SenseVisual asset={asset} icon="lucide:utensils" mediaBaseUrl={base} />);
    const image = container.querySelector("img");
    expect(image).toHaveAttribute("src", `${base}/${asset.path}`);
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("aria-hidden", "true");
    expect(image).toHaveAttribute("loading", "eager");
    expect(image).toHaveAttribute("decoding", "async");
    expect(image?.className).toContain("object-contain");
    expect(image?.parentElement?.className).toContain("rounded-2xl");
    expect(screen.queryByText(asset.alt)).not.toBeInTheDocument();
  });

  it("falls back to the icon when the image fails", () => {
    const { container } = render(<SenseVisual asset={asset} icon="lucide:utensils" mediaBaseUrl={base} />);
    const image = container.querySelector("img");
    expect(image).not.toBeNull();
    if (!image) {
      return;
    }
    fireEvent.error(image);
    expect(container.querySelector("img")).not.toBeInTheDocument();
    expect(container.querySelector("[data-icon='lucide:utensils']")).toBeInTheDocument();
  });

  it("renders the icon when the asset or base URL is missing", () => {
    const missing = render(<SenseVisual asset={null} icon="lucide:cooking-pot" mediaBaseUrl={base} />);
    expect(missing.container.querySelector("img")).not.toBeInTheDocument();
    expect(missing.container.querySelector("[data-icon='lucide:cooking-pot']")).toBeInTheDocument();
    missing.unmount();

    const unset = render(<SenseVisual asset={asset} icon="lucide:cooking-pot" mediaBaseUrl="" />);
    expect(unset.container.querySelector("img")).not.toBeInTheDocument();
    expect(unset.container.querySelector("[data-icon='lucide:cooking-pot']")).toBeInTheDocument();
  });
});
