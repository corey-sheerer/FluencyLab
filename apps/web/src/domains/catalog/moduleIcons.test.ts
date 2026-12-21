import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isPermissiveIconName } from "@/components/ui/icon-allowlist";
import {
  ALL_MODULE_ICONS,
  CURATED_MODULE_ICONS,
  DEFAULT_MODULE_ICON,
  DEFAULT_VISIBLE_ICON_COUNT,
  EXTRA_MODULE_ICONS,
  findModuleIconOption,
  searchModuleIcons,
} from "@/domains/catalog/moduleIcons";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(testDir, "../../..");
const lucideIconsPath = path.join(webRoot, "node_modules/@iconify-json/lucide/icons.json");

describe("curated and searchable module icons", () => {
  it("contains 44 curated icons and unique, valid entries across ALL_MODULE_ICONS", () => {
    expect(CURATED_MODULE_ICONS).toHaveLength(44);
    expect(EXTRA_MODULE_ICONS.length).toBeGreaterThanOrEqual(35);
    expect(ALL_MODULE_ICONS).toHaveLength(CURATED_MODULE_ICONS.length + EXTRA_MODULE_ICONS.length);

    const seenIcons = new Set<string>();
    const seenLabels = new Set<string>();

    for (const option of ALL_MODULE_ICONS) {
      expect(option.icon.startsWith("lucide:")).toBe(true);
      expect(isPermissiveIconName(option.icon)).toBe(true);
      expect(seenIcons.has(option.icon)).toBe(false);
      seenIcons.add(option.icon);

      const trimmedLabel = option.label.trim();
      expect(trimmedLabel.length).toBeGreaterThan(0);
      expect(trimmedLabel.startsWith("lucide:")).toBe(false);
      expect(seenLabels.has(trimmedLabel)).toBe(false);
      seenLabels.add(trimmedLabel);

      expect(option.keywords.length).toBeGreaterThan(0);
      for (const keyword of option.keywords) {
        expect(keyword.trim().length).toBeGreaterThan(0);
        expect(keyword).toBe(keyword.toLowerCase());
      }
    }
  });

  it("places DEFAULT_MODULE_ICON within the first DEFAULT_VISIBLE_ICON_COUNT items", () => {
    expect(DEFAULT_VISIBLE_ICON_COUNT).toBe(20);
    const defaultIndex = CURATED_MODULE_ICONS.findIndex((option) => option.icon === DEFAULT_MODULE_ICON);
    expect(defaultIndex).toBeGreaterThanOrEqual(0);
    expect(defaultIndex).toBeLessThan(DEFAULT_VISIBLE_ICON_COUNT);
  });

  it("resolves every icon name in ALL_MODULE_ICONS against the installed lucide Iconify collection", async () => {
    const raw = await readFile(lucideIconsPath, "utf8");
    const collection = JSON.parse(raw) as {
      icons?: Record<string, unknown>;
      aliases?: Record<string, unknown>;
    };
    const validNames = new Set([
      ...Object.keys(collection.icons ?? {}),
      ...Object.keys(collection.aliases ?? {}),
    ]);

    const missing = ALL_MODULE_ICONS.map((option) => option.icon.slice("lucide:".length)).filter(
      (name) => !validNames.has(name),
    );
    expect(missing).toEqual([]);
  });

  it("returns CURATED_MODULE_ICONS for empty or whitespace-only queries", () => {
    expect(searchModuleIcons("")).toBe(CURATED_MODULE_ICONS);
    expect(searchModuleIcons("   \t\n ")).toBe(CURATED_MODULE_ICONS);
  });

  it("ranks exact and prefix matches first for pet, dog, and animal queries", () => {
    const dogResults = searchModuleIcons("dog");
    expect(dogResults[0]?.icon).toBe("lucide:dog");
    expect(dogResults.some((option) => option.icon === "lucide:paw-print")).toBe(true);

    const petResults = searchModuleIcons("pet");
    const petLabels = petResults.slice(0, 8).map((option) => option.label);
    expect(petLabels).toContain("Paw print");
    expect(petLabels).toContain("Dog");
    expect(petLabels).toContain("Cat");
    expect(petLabels).toContain("Bird");
    expect(petLabels).toContain("Fish");
    expect(petLabels).toContain("Rabbit");
    expect(petLabels).toContain("Turtle");

    const animalResults = searchModuleIcons("animal");
    const animalIcons = animalResults.map((option) => option.icon);
    expect(animalIcons).toContain("lucide:paw-print");
    expect(animalIcons).toContain("lucide:dog");
    expect(animalIcons).toContain("lucide:cat");
    expect(animalIcons).toContain("lucide:panda");
  });

  it("folds diacritics and matches multi-token queries", () => {
    const musicResults = searchModuleIcons("música");
    expect(musicResults.map((option) => option.icon)).toContain("lucide:music");
    expect(musicResults.map((option) => option.icon)).toContain("lucide:guitar");

    const birdResults = searchModuleIcons("PÁJARO");
    expect(birdResults[0]?.icon).toBe("lucide:bird");

    const multiTokenResults = searchModuleIcons("pet cat");
    expect(multiTokenResults.map((option) => option.icon)).toContain("lucide:cat");
    expect(multiTokenResults.map((option) => option.icon)).toContain("lucide:paw-print");
    expect(multiTokenResults.map((option) => option.icon)).not.toContain("lucide:dog");
  });

  it("looks up both curated and extra icons via findModuleIconOption", () => {
    expect(findModuleIconOption("lucide:dog")?.label).toBe("Dog");
    expect(findModuleIconOption("lucide:book-open")?.label).toBe("Open book");
    expect(findModuleIconOption("lucide:non-existent-icon")).toBeUndefined();
  });
});
