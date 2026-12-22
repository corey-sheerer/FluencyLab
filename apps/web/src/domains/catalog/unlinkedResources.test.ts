import { describe, expect, it } from "vitest";

import type { CatalogModule, CatalogResource } from "@/domains/catalog/schemas";
import {
  buildHomeLibraryItems,
  buildUnifiedLibraryItems,
  getUnlinkedPersonalResources,
  searchResources,
} from "@/domains/catalog/unlinkedResources";

function makeModule(overrides: Partial<CatalogModule> = {}): CatalogModule {
  return {
    schema_version: "1.0",
    id: "MOD-0000000000000001",
    slug: "module-slug",
    language: "es-419",
    visibility: "personal",
    owner_user_id: "uid-alice",
    curation_status: "private",
    cefr_level: "A2",
    title: "Module Title",
    description: "Description",
    visual_icon: "lucide:book-open",
    resources: [],
    updated_at: "2026-12-21T12:00:00Z",
    ...overrides,
  };
}

function makeResource(overrides: Partial<CatalogResource> = {}): CatalogResource {
  return {
    schema_version: "1.0",
    id: "VOCAB-0000000000000001",
    language: "es-419",
    resource_type: "vocabulary",
    visibility: "personal",
    owner_user_id: "uid-alice",
    curation_status: "private",
    cefr_level: "A2",
    title: "Resource Title",
    visual_icon: "lucide:library",
    updated_at: "2026-12-21T12:00:00Z",
    ...overrides,
  };
}

describe("unlinkedResources helpers", () => {
  it("filters out linked resources, handles empty modules, and sorts unlinked resources by updated_at desc", () => {
    const linked = makeResource({
      id: "VOCAB-0000000000000001",
      title: "Linked Vocab",
      updated_at: "2026-12-22T10:00:00Z",
    });
    const standaloneOld = makeResource({
      id: "VOCAB-0000000000000002",
      title: "Older Standalone",
      updated_at: "2026-12-20T09:00:00Z",
    });
    const standaloneNew = makeResource({
      id: "SONG-0000000000000003",
      resource_type: "song",
      title: "Newer Standalone",
      updated_at: "2026-12-21T15:00:00Z",
    });

    const mod = makeModule({
      resources: [
        { id: linked.id, resource_type: "vocabulary", title: linked.title },
      ],
    });

    expect(
      getUnlinkedPersonalResources([mod], [standaloneOld, linked, standaloneNew]).map((r) => r.id),
    ).toEqual([standaloneNew.id, standaloneOld.id]);

    expect(
      getUnlinkedPersonalResources([], [standaloneOld, linked, standaloneNew]).map((r) => r.id),
    ).toEqual([linked.id, standaloneNew.id, standaloneOld.id]);
  });

  it("filters resources with trimmed, case- and accent-insensitive title search", () => {
    const cafe = makeResource({ id: "VOCAB-0000000000000001", title: "Café Ordering" });
    const transit = makeResource({ id: "VOCAB-0000000000000002", title: "Subway & Bus" });

    expect(searchResources([cafe, transit], "   ")).toEqual([cafe, transit]);
    expect(searchResources([cafe, transit], "  cafe ")).toEqual([cafe]);
    expect(searchResources([cafe, transit], "CAFÉ")).toEqual([cafe]);
    expect(searchResources([cafe, transit], "bus")).toEqual([transit]);
  });

  it("builds Home library items with personal modules first, then unlinked resources, sorted by recency and capped at 4", () => {
    const modOlder = makeModule({
      id: "MOD-0000000000000001",
      title: "Older Module",
      updated_at: "2026-12-20T10:00:00Z",
      resources: [
        { id: "VOCAB-0000000000000010", resource_type: "vocabulary", title: "Linked" },
      ],
    });
    const modNewer = makeModule({
      id: "MOD-0000000000000002",
      title: "Newer Module",
      updated_at: "2026-12-22T10:00:00Z",
    });

    const linkedRes = makeResource({
      id: "VOCAB-0000000000000010",
      title: "Linked",
      updated_at: "2026-12-23T10:00:00Z",
    });
    const unlinked1 = makeResource({
      id: "VOCAB-0000000000000011",
      title: "Unlinked 1",
      updated_at: "2026-12-21T08:00:00Z",
    });
    const unlinked2 = makeResource({
      id: "VOCAB-0000000000000012",
      title: "Unlinked 2",
      updated_at: "2026-12-22T08:00:00Z",
    });
    const unlinked3 = makeResource({
      id: "VOCAB-0000000000000013",
      title: "Unlinked 3",
      updated_at: "2026-12-19T08:00:00Z",
    });

    const items = buildHomeLibraryItems(
      [modOlder, modNewer],
      [unlinked3, linkedRes, unlinked1, unlinked2],
    );

    expect(items).toEqual([
      { kind: "module", module: modNewer },
      { kind: "module", module: modOlder },
      { kind: "resource", resource: unlinked2 },
      { kind: "resource", resource: unlinked1 },
    ]);

    expect(buildHomeLibraryItems([modOlder, modNewer], [unlinked1], 0)).toEqual([]);

    const fiveModules = [1, 2, 3, 4, 5].map((index) =>
      makeModule({
        id: `MOD-000000000000000${index}`,
        title: `Module ${index}`,
        updated_at: `2026-12-2${index}T10:00:00Z`,
      }),
    );
    const squeezed = buildHomeLibraryItems(fiveModules, [unlinked1, unlinked2]);
    expect(squeezed).toHaveLength(4);
    expect(squeezed.every((item) => item.kind === "module")).toBe(true);
    expect(squeezed.map((item) => (item.kind === "module" ? item.module.id : ""))).toEqual([
      "MOD-0000000000000005",
      "MOD-0000000000000004",
      "MOD-0000000000000003",
      "MOD-0000000000000002",
    ]);
  });

  it("builds unified library items interleaved by updated_at desc with id asc tie-breaking and type filters", () => {
    const modNewest = makeModule({
      id: "MOD-0000000000000002",
      title: "Newest Module",
      updated_at: "2026-12-22T12:00:00Z",
    });
    const resMid = makeResource({
      id: "VOCAB-0000000000000003",
      title: "Mid Resource",
      updated_at: "2026-12-21T15:00:00Z",
    });
    const modTie = makeModule({
      id: "MOD-0000000000000001",
      title: "Tie Module",
      updated_at: "2026-12-20T10:00:00Z",
    });
    const resTie = makeResource({
      id: "VOCAB-0000000000000001",
      title: "Tie Resource",
      updated_at: "2026-12-20T10:00:00Z",
    });
    const resOldest = makeResource({
      id: "SONG-0000000000000004",
      resource_type: "song",
      title: "Oldest Song",
      updated_at: "2026-12-19T08:00:00Z",
    });

    expect(
      buildUnifiedLibraryItems(
        [modTie, modNewest],
        [resOldest, resTie, resMid],
        "all",
      ),
    ).toEqual([
      { kind: "module", module: modNewest },
      { kind: "resource", resource: resMid },
      { kind: "module", module: modTie },
      { kind: "resource", resource: resTie },
      { kind: "resource", resource: resOldest },
    ]);

    expect(
      buildUnifiedLibraryItems([modTie, modNewest], [resOldest, resTie, resMid], "modules"),
    ).toEqual([
      { kind: "module", module: modNewest },
      { kind: "module", module: modTie },
    ]);

    expect(
      buildUnifiedLibraryItems([modTie, modNewest], [resOldest, resTie, resMid], "resources"),
    ).toEqual([
      { kind: "resource", resource: resMid },
      { kind: "resource", resource: resTie },
      { kind: "resource", resource: resOldest },
    ]);
  });
});
