import { describe, expect, it } from "vitest";

import {
  parseCreateResourcesSearch,
  parseCreateSearch,
  parseModuleId,
  resolveLegacyCreateRedirect,
} from "./createSearch";

describe("parseModuleId", () => {
  it("accepts valid IDs and trims surrounding whitespace", () => {
    expect(parseModuleId("MOD-A17C4E90B2D86F31")).toBe("MOD-A17C4E90B2D86F31");
    expect(parseModuleId("  mod_01-abc  ")).toBe("mod_01-abc");
    expect(parseModuleId("A".repeat(128))).toBe("A".repeat(128));
  });

  it("rejects empty, oversized, unsafe, and non-string values", () => {
    const invalid: readonly unknown[] = [
      undefined,
      null,
      42,
      true,
      {},
      [],
      "",
      "   ",
      "A".repeat(129),
      "bad/id",
      "bad?id",
      "..",
      "../secret",
      "mod 1",
      "<script>",
    ];

    for (const value of invalid) {
      expect(parseModuleId(value)).toBeUndefined();
    }
  });
});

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

describe("parseCreateResourcesSearch", () => {
  it("returns trimmed module when valid", () => {
    expect(parseCreateResourcesSearch({ module: "  MOD-A17C4E90B2D86F31  " })).toEqual({
      module: "MOD-A17C4E90B2D86F31",
    });
  });

  it("omits module key when absent or invalid", () => {
    for (const raw of [{}, { module: undefined }, { module: "" }, { module: "bad/id" }, { module: 123 }]) {
      const result = parseCreateResourcesSearch(raw);
      expect(result).toEqual({});
      expect("module" in result).toBe(false);
    }
  });
});

describe("resolveLegacyCreateRedirect", () => {
  it("returns null for clean search strings or unrelated query params", () => {
    expect(resolveLegacyCreateRedirect("")).toBeNull();
    expect(resolveLegacyCreateRedirect("?foo=bar&baz=1")).toBeNull();
  });

  it("routes tab=modules to /create/module and drops any module param", () => {
    expect(resolveLegacyCreateRedirect("?tab=modules")).toEqual({ to: "/create/module" });
    expect(resolveLegacyCreateRedirect("?tab=modules&module=MOD-A17C4E90B2D86F31")).toEqual({
      to: "/create/module",
    });
  });

  it("routes tab=resources to /create/resources with optional validated module", () => {
    const withoutModule = resolveLegacyCreateRedirect("?tab=resources");
    expect(withoutModule).toEqual({ to: "/create/resources" });
    expect("module" in (withoutModule ?? {})).toBe(false);

    expect(resolveLegacyCreateRedirect("?tab=resources&module=MOD-A17C4E90B2D86F31")).toEqual({
      to: "/create/resources",
      module: "MOD-A17C4E90B2D86F31",
    });

    const invalidModule = resolveLegacyCreateRedirect("?tab=resources&module=bad/id");
    expect(invalidModule).toEqual({ to: "/create/resources" });
    expect("module" in (invalidModule ?? {})).toBe(false);
  });

  it("routes valid module with missing or invalid tab to /create/resources", () => {
    expect(resolveLegacyCreateRedirect("?module=MOD-A17C4E90B2D86F31")).toEqual({
      to: "/create/resources",
      module: "MOD-A17C4E90B2D86F31",
    });
    expect(resolveLegacyCreateRedirect("?tab=bogus&module=MOD-A17C4E90B2D86F31")).toEqual({
      to: "/create/resources",
      module: "MOD-A17C4E90B2D86F31",
    });
    expect(resolveLegacyCreateRedirect("?module=%20%20MOD-1%20%20")).toEqual({
      to: "/create/resources",
      module: "MOD-1",
    });
  });

  it("falls back to clean /create when tab/module params are invalid or case-mismatched", () => {
    expect(resolveLegacyCreateRedirect("?tab=bogus")).toEqual({ to: "/create" });
    expect(resolveLegacyCreateRedirect("?tab=Modules")).toEqual({ to: "/create" });
    expect(resolveLegacyCreateRedirect("?module=bad/id")).toEqual({ to: "/create" });
    expect(resolveLegacyCreateRedirect("?module=")).toEqual({ to: "/create" });
    expect(resolveLegacyCreateRedirect("?module=%20%20%20")).toEqual({ to: "/create" });
    expect(resolveLegacyCreateRedirect(`?module=${"A".repeat(129)}`)).toEqual({ to: "/create" });
  });
});
