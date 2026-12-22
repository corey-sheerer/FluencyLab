import { compareUpdatedAtDesc } from "@/domains/catalog/moduleResources";
import type { CatalogModule, CatalogResource } from "@/domains/catalog/schemas";

export type HomeLibraryItem =
  | { kind: "module"; module: CatalogModule }
  | { kind: "resource"; resource: CatalogResource };

export type PersonalLibraryFilter = "all" | "modules" | "resources";

export type PersonalLibraryItem = HomeLibraryItem;

function compareLibraryItemsDesc(
  a: { updated_at: string; id: string },
  b: { updated_at: string; id: string },
): number {
  const recency = compareUpdatedAtDesc(a, b);
  if (recency !== 0) {
    return recency;
  }
  return a.id.localeCompare(b.id);
}

function libraryItemTimestampEntry(item: PersonalLibraryItem): { updated_at: string; id: string } {
  return item.kind === "module" ? item.module : item.resource;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Returns personal resources not referenced by any personal module,
 * ordered by `updated_at` descending.
 */
export function getUnlinkedPersonalResources(
  personalModules: readonly CatalogModule[],
  personalResources: readonly CatalogResource[],
): CatalogResource[] {
  const linkedIds = new Set<string>();
  for (const module of personalModules) {
    for (const ref of module.resources) {
      linkedIds.add(ref.id);
    }
  }

  return personalResources
    .filter((resource) => !linkedIds.has(resource.id))
    .sort(compareUpdatedAtDesc);
}

/**
 * Filters resources by normalized, case- and accent-insensitive title substring.
 */
export function searchResources(
  resources: readonly CatalogResource[],
  query: string,
): CatalogResource[] {
  const needle = normalizeSearchText(query);
  if (needle.length === 0) {
    return [...resources];
  }

  return resources.filter((resource) => normalizeSearchText(resource.title).includes(needle));
}

/**
 * Builds the Home "Your Library" list: personal modules first (newest first),
 * followed by unlinked personal resources (newest first), capped at `limit`.
 */
export function buildHomeLibraryItems(
  personalModules: readonly CatalogModule[],
  personalResources: readonly CatalogResource[],
  limit = 4,
): HomeLibraryItem[] {
  if (!Number.isFinite(limit) || limit <= 0) {
    return [];
  }

  const maxItems = Math.trunc(limit);
  const sortedModules = [...personalModules].sort(compareUpdatedAtDesc);
  const unlinkedResources = getUnlinkedPersonalResources(personalModules, personalResources);

  const items: HomeLibraryItem[] = [
    ...sortedModules.map((module): HomeLibraryItem => ({ kind: "module", module })),
    ...unlinkedResources.map((resource): HomeLibraryItem => ({ kind: "resource", resource })),
  ];

  return items.slice(0, maxItems);
}

/**
 * Builds the unified "My Library" item list filtered by type and sorted
 * interleaved by `updated_at` descending (tie-breaking by `id` ascending).
 */
export function buildUnifiedLibraryItems(
  modules: readonly CatalogModule[],
  unlinkedResources: readonly CatalogResource[],
  filter: PersonalLibraryFilter = "all",
): PersonalLibraryItem[] {
  if (filter === "modules") {
    return [...modules]
      .sort(compareLibraryItemsDesc)
      .map((module): PersonalLibraryItem => ({ kind: "module", module }));
  }

  if (filter === "resources") {
    return [...unlinkedResources]
      .sort(compareLibraryItemsDesc)
      .map((resource): PersonalLibraryItem => ({ kind: "resource", resource }));
  }

  const combined: PersonalLibraryItem[] = [
    ...modules.map((module): PersonalLibraryItem => ({ kind: "module", module })),
    ...unlinkedResources.map((resource): PersonalLibraryItem => ({ kind: "resource", resource })),
  ];

  return combined.sort((a, b) =>
    compareLibraryItemsDesc(libraryItemTimestampEntry(a), libraryItemTimestampEntry(b)),
  );
}
