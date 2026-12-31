import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isPermissiveIconName } from "@/components/ui/icon-allowlist";
import {
  ALL_CATALOG_ICONS,
  CURATED_CATALOG_ICONS,
  DEFAULT_MODULE_ICON,
  DEFAULT_RESOURCE_ICON,
  DEFAULT_VISIBLE_ICON_COUNT,
  EXTRA_CATALOG_ICONS,
  findCatalogIconOption,
  formatCustomIconLabel,
  searchCatalogIcons,
} from "@/domains/catalog/catalogIcons";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(testDir, "../../..");
const lucideIconsPath = path.join(webRoot, "node_modules/@iconify-json/lucide/icons.json");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

describe("curated and searchable catalog icons", () => {
  it("contains 44 curated icons and unique, valid entries across ALL_CATALOG_ICONS", () => {
    expect(CURATED_CATALOG_ICONS).toHaveLength(44);
    expect(EXTRA_CATALOG_ICONS.length).toBeGreaterThanOrEqual(46);
    expect(ALL_CATALOG_ICONS).toHaveLength(CURATED_CATALOG_ICONS.length + EXTRA_CATALOG_ICONS.length);

    const seenIcons = new Set<string>();
    const seenLabels = new Set<string>();

    for (const option of ALL_CATALOG_ICONS) {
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

  it("places DEFAULT_MODULE_ICON within the first DEFAULT_VISIBLE_ICON_COUNT items and exports DEFAULT_RESOURCE_ICON", () => {
    expect(DEFAULT_VISIBLE_ICON_COUNT).toBe(20);
    expect(DEFAULT_MODULE_ICON).toBe("lucide:book-open");
    expect(DEFAULT_RESOURCE_ICON).toBe("lucide:library");

    const defaultIndex = CURATED_CATALOG_ICONS.findIndex(
      (option) => option.icon === DEFAULT_MODULE_ICON,
    );
    expect(defaultIndex).toBeGreaterThanOrEqual(0);
    expect(defaultIndex).toBeLessThan(DEFAULT_VISIBLE_ICON_COUNT);
  });

  it("resolves every lucide icon name in ALL_CATALOG_ICONS against the installed lucide Iconify collection", async () => {
    const raw = await readFile(lucideIconsPath, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      throw new Error("Expected Lucide icons.json to parse as an object");
    }

    const icons = isRecord(parsed.icons) ? parsed.icons : {};
    const aliases = isRecord(parsed.aliases) ? parsed.aliases : {};
    const validNames = new Set([...Object.keys(icons), ...Object.keys(aliases)]);

    const missing = ALL_CATALOG_ICONS.filter((option) => option.icon.startsWith("lucide:"))
      .map((option) => option.icon.slice("lucide:".length))
      .filter((name) => !validNames.has(name));
    expect(missing).toEqual([]);
  });

  it("returns CURATED_CATALOG_ICONS for empty, whitespace-only, or punctuation-only queries", () => {
    expect(searchCatalogIcons("")).toBe(CURATED_CATALOG_ICONS);
    expect(searchCatalogIcons("   \t\n ")).toBe(CURATED_CATALOG_ICONS);
    expect(searchCatalogIcons("& / ; : ()")).toBe(CURATED_CATALOG_ICONS);
    expect(searchCatalogIcons(" , & / ")).toBe(CURATED_CATALOG_ICONS);
  });

  it("ranks exact and prefix matches first for pet, dog, and animal queries", () => {
    const dogResults = searchCatalogIcons("dog");
    expect(dogResults[0]?.icon).toBe("lucide:dog");
    expect(dogResults.some((option) => option.icon === "lucide:paw-print")).toBe(true);

    const petResults = searchCatalogIcons("pet");
    const petLabels = petResults.slice(0, 8).map((option) => option.label);
    expect(petLabels).toContain("Paw print");
    expect(petLabels).toContain("Dog");
    expect(petLabels).toContain("Cat");
    expect(petLabels).toContain("Bird");
    expect(petLabels).toContain("Fish");
    expect(petLabels).toContain("Rabbit");
    expect(petLabels).toContain("Turtle");

    const animalResults = searchCatalogIcons("animal");
    const animalIcons = animalResults.map((option) => option.icon);
    expect(animalIcons).toContain("lucide:paw-print");
    expect(animalIcons).toContain("lucide:dog");
    expect(animalIcons).toContain("lucide:cat");
    expect(animalIcons).toContain("lucide:panda");
  });

  it("folds diacritics and matches multi-token queries", () => {
    const musicResults = searchCatalogIcons("música");
    expect(musicResults.map((option) => option.icon)).toContain("lucide:music");
    expect(musicResults.map((option) => option.icon)).toContain("lucide:guitar");

    const birdResults = searchCatalogIcons("PÁJARO");
    expect(birdResults[0]?.icon).toBe("lucide:bird");

    const multiTokenResults = searchCatalogIcons("pet cat");
    expect(multiTokenResults.map((option) => option.icon)).toContain("lucide:cat");
    expect(multiTokenResults.map((option) => option.icon)).toContain("lucide:paw-print");
    expect(multiTokenResults.map((option) => option.icon)).not.toContain("lucide:dog");
  });

  it("surfaces airplane, luggage, and new airport icons for English and Spanish airport & travel queries", () => {
    const expectedAirportIcons = [
      "lucide:plane",
      "lucide:luggage",
      "lucide:plane-takeoff",
      "lucide:plane-landing",
      "lucide:tickets-plane",
      "lucide:tower-control",
      "lucide:baggage-claim",
    ];

    for (const query of ["Airport & Travel", "airport and travel", "viaje y aeropuerto"]) {
      const resultIcons = searchCatalogIcons(query).map((option) => option.icon);
      for (const expectedIcon of expectedAirportIcons) {
        expect(resultIcons).toContain(expectedIcon);
      }
    }
  });

  it("supports hyphenated slug searches and spaced queries", () => {
    const hyphenated = searchCatalogIcons("plane-takeoff");
    expect(hyphenated.map((option) => option.icon)).toContain("lucide:plane-takeoff");

    const spaced = searchCatalogIcons("plane takeoff");
    expect(spaced[0]?.icon).toBe("lucide:plane-takeoff");

    expect(searchCatalogIcons("baggage-claim").map((option) => option.icon)).toContain(
      "lucide:baggage-claim",
    );
    expect(searchCatalogIcons("map-pin").map((option) => option.icon)).toContain("lucide:map-pin");
  });

  it("falls back to matching stop-word tokens when all query tokens are stop words", () => {
    const andResults = searchCatalogIcons("and");
    expect(andResults.length).toBeGreaterThan(0);
    expect(andResults).not.toBe(CURATED_CATALOG_ICONS);
    expect(andResults.map((option) => option.icon)).toContain("lucide:panda");

    const multiStopResults = searchCatalogIcons("and or");
    expect(multiStopResults.map((option) => option.icon)).toContain("lucide:landmark");
    expect(multiStopResults.map((option) => option.icon)).not.toContain("lucide:panda");
  });

  it("supports searching and looking up lucide:library and other catalog icons", () => {
    expect(searchCatalogIcons("library")[0]?.icon).toBe("lucide:library");
    expect(searchCatalogIcons("vocabulary").map((option) => option.icon)).toContain(
      "lucide:library",
    );
    expect(searchCatalogIcons("biblioteca").map((option) => option.icon)).toContain(
      "lucide:library",
    );

    expect(findCatalogIconOption("lucide:library")?.label).toBe("Library");
    expect(findCatalogIconOption("lucide:dog")?.label).toBe("Dog");
    expect(findCatalogIconOption("lucide:book-open")?.label).toBe("Open book");
    expect(findCatalogIconOption("lucide:non-existent-icon")).toBeUndefined();
  });

  it("formats custom icon labels without exposing raw pack prefixes", () => {
    expect(formatCustomIconLabel("lucide:anchor")).toBe("Anchor");
    expect(formatCustomIconLabel("fluent-emoji-flat:shallow-pan-of-food")).toBe(
      "Shallow pan of food",
    );
    expect(formatCustomIconLabel("noto:airplane-departure")).toBe("Airplane departure");
    expect(formatCustomIconLabel("lucide:anchor")).not.toContain("lucide:");
    expect(formatCustomIconLabel("fluent-emoji-flat:shallow-pan-of-food")).not.toContain(
      "fluent-emoji-flat:",
    );
  });
});
