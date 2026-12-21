import { describe, expect, it } from "vitest";

import { parseCreateSearch } from "./createSearch";

describe("parseCreateSearch", () => {
  it("defaults missing tab to resources and omits module when absent", () => {
    const result = parseCreateSearch({});
    expect(result).toEqual({ tab: "resources" });
    expect("module" in result).toBe(false);
  });

  it("preserves valid tab values", () => {
    expect(parseCreateSearch({ tab: "resources" })).toEqual({ tab: "resources" });
    expect(parseCreateSearch({ tab: "modules" })).toEqual({ tab: "modules" });
  });

  it("coerces invalid, wrong-case, and non-string tab values to resources", () => {
    expect(parseCreateSearch({ tab: "Modules" })).toEqual({ tab: "resources" });
    expect(parseCreateSearch({ tab: "unknown" })).toEqual({ tab: "resources" });
    expect(parseCreateSearch({ tab: 123 })).toEqual({ tab: "resources" });
    expect(parseCreateSearch({ tab: null })).toEqual({ tab: "resources" });
    expect(parseCreateSearch({ tab: true })).toEqual({ tab: "resources" });
  });

  it("accepts valid module IDs and trims surrounding whitespace", () => {
    expect(parseCreateSearch({ tab: "resources", module: "MOD-A17C4E90B2D86F31" })).toEqual({
      tab: "resources",
      module: "MOD-A17C4E90B2D86F31",
    });

    expect(parseCreateSearch({ tab: "modules", module: "  MOD-1  " })).toEqual({
      tab: "modules",
      module: "MOD-1",
    });

    const maxLenId = "A".repeat(128);
    expect(parseCreateSearch({ module: maxLenId })).toEqual({
      tab: "resources",
      module: maxLenId,
    });
  });

  it("omits module key for empty, non-string, oversized, control-char, or unsafe inputs", () => {
    const invalidModules: readonly unknown[] = [
      undefined,
      null,
      42,
      {},
      [],
      "",
      "   ",
      "A".repeat(129),
      "<script>",
      "mod 1",
      "mod/1",
      "mod\n1",
      "mod\u00001",
    ];

    for (const module of invalidModules) {
      const result = parseCreateSearch({ tab: "modules", module });
      expect(result).toEqual({ tab: "modules" });
      expect("module" in result).toBe(false);
    }
  });
});
