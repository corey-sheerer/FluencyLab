import { resolveMediaUrl } from "@/lib/media/resolveMediaUrl";
import type { StudyVisualAsset } from "@/domains/study/studySense";

export interface MediaPreloader {
  preload(url: string): void;
}

export const browserMediaPreloader: MediaPreloader = {
  preload(url) {
    if (typeof Image === "undefined") {
      return;
    }
    const image = new Image();
    image.decoding = "async";
    image.src = url;
  },
};

export function preloadNextVisual(
  cards: readonly { visualAsset: StudyVisualAsset | null }[],
  index: number,
  preloader: MediaPreloader,
  baseUrl?: string,
  includeCurrent = false,
): void {
  const targets = includeCurrent ? [cards[index], cards[index + 1]] : [cards[index + 1]];
  for (const card of targets) {
    const asset = card?.visualAsset;
    if (!asset) {
      continue;
    }
    const url = resolveMediaUrl(asset.path, baseUrl);
    if (url) {
      preloader.preload(url);
    }
  }
}
