import { describe, expect, it } from "vitest";

import {
  parseCatalogSearch,
  parseLoginSearch,
  parseStudySearch,
} from "@/app/routeSearchSchemas";

describe("parseCatalogSearch", () => {
  it("preserves tab=library and strips unknown keys", () => {
    expect(parseCatalogSearch({ tab: "library", extra: "ignored" })).toEqual({
      tab: "library",
    });
  });

  it("strips invalid or absent tab values without leaving undefined keys", () => {
    for (const raw of [{}, { tab: "catalog" }, { tab: "bogus" }, { tab: 42 }, { tab: null }]) {
      const result = parseCatalogSearch(raw);
      expect(result).toEqual({});
      expect("tab" in result).toBe(false);
    }
  });
});

describe("parseStudySearch", () => {
  it("preserves valid module and from=library", () => {
    expect(parseStudySearch({ module: "MOD-1", from: "library" })).toEqual({
      module: "MOD-1",
      from: "library",
    });
  });

  it("strips empty/non-string module and non-library from values without undefined keys", () => {
    const empty = parseStudySearch({ module: "", from: "home" });
    expect(empty).toEqual({});
    expect("module" in empty).toBe(false);
    expect("from" in empty).toBe(false);

    const partial = parseStudySearch({ module: 123, from: "library" });
    expect(partial).toEqual({ from: "library" });
    expect("module" in partial).toBe(false);
  });
});

describe("parseLoginSearch", () => {
  it("preserves string redirect and strips non-string values without undefined keys", () => {
    expect(parseLoginSearch({ redirect: "/catalog?tab=library" })).toEqual({
      redirect: "/catalog?tab=library",
    });

    for (const raw of [{}, { redirect: 123 }, { redirect: null }, { redirect: ["a"] }]) {
      const result = parseLoginSearch(raw);
      expect(result).toEqual({});
      expect("redirect" in result).toBe(false);
    }
  });
});
