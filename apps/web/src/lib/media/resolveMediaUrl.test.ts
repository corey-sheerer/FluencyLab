import { describe, expect, it } from "vitest";

import { preloadNextVisual, type MediaPreloader } from "@/lib/media/mediaPreloader";
import { resolveMediaUrl } from "@/lib/media/resolveMediaUrl";
import type { StudyVisualAsset } from "@/domains/study/studySense";

const asset: StudyVisualAsset = {
  path: "senses/editorial-v1/noun-fork-9c41e8a2.webp",
  conceptKey: "noun:fork",
  alt: "A single silver metal fork",
  styleVersion: "editorial-v1",
};

describe("resolveMediaUrl", () => {
  it("returns null when the base URL is empty", () => {
    expect(resolveMediaUrl(asset.path, "")).toBeNull();
    expect(resolveMediaUrl(asset.path, "   ")).toBeNull();
  });

  it("joins a base URL and a relative asset path", () => {
    expect(resolveMediaUrl(asset.path, "https://storage.googleapis.com/fluencylab-media-dev/")).toBe(
      "https://storage.googleapis.com/fluencylab-media-dev/senses/editorial-v1/noun-fork-9c41e8a2.webp",
    );
  });

  it("rejects paths that are not portable relative files", () => {
    const base = "https://media.test";
    expect(resolveMediaUrl("/senses/editorial-v1/noun-fork-9c41e8a2.webp", base)).toBeNull();
    expect(resolveMediaUrl("senses/../secret.webp", base)).toBeNull();
    expect(resolveMediaUrl("https://evil.test/fork.webp", base)).toBeNull();
    expect(resolveMediaUrl("senses\\fork.webp", base)).toBeNull();
  });
});

describe("preloadNextVisual", () => {
  it("preloads the following card, and the current card when it is still hidden", () => {
    const seen: string[] = [];
    const preloader: MediaPreloader = {
      preload(url) {
        seen.push(url);
      },
    };
    const cards = [{ visualAsset: asset }, { visualAsset: { ...asset, path: "senses/editorial-v1/noun-spoon-aabbccdd.webp" } }];
    preloadNextVisual(cards, 0, preloader, "https://media.test");
    preloadNextVisual(cards, 1, preloader, "https://media.test");
    preloadNextVisual(cards, 0, preloader, "");
    expect(seen).toEqual(["https://media.test/senses/editorial-v1/noun-spoon-aabbccdd.webp"]);
    preloadNextVisual(cards, 0, preloader, "https://media.test", true);
    expect(seen).toEqual([
      "https://media.test/senses/editorial-v1/noun-spoon-aabbccdd.webp",
      "https://media.test/senses/editorial-v1/noun-fork-9c41e8a2.webp",
      "https://media.test/senses/editorial-v1/noun-spoon-aabbccdd.webp",
    ]);
  });
});
