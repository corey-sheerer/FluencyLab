import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isPermissiveIconName } from "@/components/ui/icon-allowlist";
import {
  CURATED_MODULE_ICONS,
  DEFAULT_MODULE_ICON,
  DEFAULT_VISIBLE_ICON_COUNT,
} from "@/domains/catalog/moduleIcons";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(testDir, "../../..");
const lucideIconsPath = path.join(webRoot, "node_modules/@iconify-json/lucide/icons.json");

describe("curated module icons", () => {
  it("contains exactly 44 unique curated lucide icons with unique human-readable labels", () => {
    expect(CURATED_MODULE_ICONS).toHaveLength(44);

    const seenIcons = new Set<string>();
    const seenLabels = new Set<string>();

    for (const option of CURATED_MODULE_ICONS) {
      expect(option.icon.startsWith("lucide:")).toBe(true);
      expect(isPermissiveIconName(option.icon)).toBe(true);
      expect(seenIcons.has(option.icon)).toBe(false);
      seenIcons.add(option.icon);

      const trimmedLabel = option.label.trim();
      expect(trimmedLabel.length).toBeGreaterThan(0);
      expect(trimmedLabel.startsWith("lucide:")).toBe(false);
      expect(seenLabels.has(trimmedLabel)).toBe(false);
      seenLabels.add(trimmedLabel);
    }
  });

  it("places DEFAULT_MODULE_ICON within the first DEFAULT_VISIBLE_ICON_COUNT items", () => {
    expect(DEFAULT_VISIBLE_ICON_COUNT).toBe(20);
    const defaultIndex = CURATED_MODULE_ICONS.findIndex((option) => option.icon === DEFAULT_MODULE_ICON);
    expect(defaultIndex).toBeGreaterThanOrEqual(0);
    expect(defaultIndex).toBeLessThan(DEFAULT_VISIBLE_ICON_COUNT);
  });

  it("resolves every curated icon name against the installed lucide Iconify collection", async () => {
    const raw = await readFile(lucideIconsPath, "utf8");
    const collection = JSON.parse(raw) as {
      icons?: Record<string, unknown>;
      aliases?: Record<string, unknown>;
    };
    const validNames = new Set([
      ...Object.keys(collection.icons ?? {}),
      ...Object.keys(collection.aliases ?? {}),
    ]);

    const missing = CURATED_MODULE_ICONS.map((option) => option.icon.slice("lucide:".length)).filter(
      (name) => !validNames.has(name),
    );
    expect(missing).toEqual([]);
  });
});
