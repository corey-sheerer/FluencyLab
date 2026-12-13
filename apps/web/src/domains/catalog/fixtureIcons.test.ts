import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(testDir, "../../..");
const repoRoot = path.resolve(webRoot, "../..");
const fixturesDir = path.join(repoRoot, "services/api/fixtures");
const iconifyDir = path.join(webRoot, "node_modules/@iconify-json");

describe("fixture visual icons", () => {
  it("resolves every fixture slug in the Iconify collection with that prefix", async () => {
    const collections = await loadIconifyCollections();
    expect(collections.get("lucide")?.has("soup")).toBe(true);
    expect(collections.get("lucide")?.has("bowl")).toBe(false);
    expect(collections.get("lucide")?.has("pepper")).toBe(false);
    expect(collections.has("phosphor")).toBe(false);

    const missing: string[] = [];
    for (const file of await jsonFiles(fixturesDir)) {
      const document: unknown = JSON.parse(await readFile(file, "utf8"));
      for (const slug of visualIcons(document)) {
        const problem = missingIcon(slug, collections);
        if (problem) {
          missing.push(`${path.relative(repoRoot, file)}: ${problem}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

async function loadIconifyCollections(): Promise<Map<string, Set<string>>> {
  const collections = new Map<string, Set<string>>();
  const entries = await readdir(iconifyDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const raw = await readFile(path.join(iconifyDir, entry.name, "icons.json"), "utf8");
    const set = JSON.parse(raw) as { prefix?: string; icons?: Record<string, unknown>; aliases?: Record<string, unknown> };
    if (!set.prefix) {
      throw new Error(`${entry.name} icons.json is missing prefix`);
    }
    collections.set(set.prefix, new Set([...Object.keys(set.icons ?? {}), ...Object.keys(set.aliases ?? {})]));
  }
  return collections;
}

function missingIcon(slug: string, collections: Map<string, Set<string>>): string | null {
  const separator = slug.indexOf(":");
  const prefix = separator > 0 ? slug.slice(0, separator) : "";
  const name = separator > 0 ? slug.slice(separator + 1) : "";
  const names = collections.get(prefix);
  if (!prefix || !name || !names) {
    return `${slug} is not in an installed Iconify collection with prefix "${prefix}"`;
  }
  if (!names.has(name)) {
    return `${slug} is missing from the ${prefix} collection`;
  }
  return null;
}

async function jsonFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return jsonFiles(fullPath);
      }
      return entry.name.endsWith(".json") ? [fullPath] : [];
    }),
  );
  return files.flat();
}

function visualIcons(node: unknown): string[] {
  if (Array.isArray(node)) {
    return node.flatMap((child) => visualIcons(child));
  }
  if (!node || typeof node !== "object") {
    return [];
  }
  return Object.entries(node).flatMap(([key, value]) => {
    if (key === "visual_icon" && typeof value === "string") {
      return [value];
    }
    return visualIcons(value);
  });
}
