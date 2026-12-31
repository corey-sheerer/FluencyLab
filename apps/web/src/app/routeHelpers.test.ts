import { describe, expect, it } from "vitest";

import {
  extractModuleIdFromPath,
  headerFor,
  resolveLoginContext,
  shellView,
} from "@/app/routeHelpers";
import type { CatalogModule } from "@/domains/catalog/schemas";

const GLOBAL_MODULE: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-1",
  slug: "cooking",
  language: "es",
  visibility: "global",
  owner_user_id: null,
  curation_status: "approved",
  cefr_level: "A2",
  title: "Cooking & Kitchen",
  description: "Kitchen Spanish.",
  visual_icon: "lucide:utensils",
  resources: [],
  updated_at: "2026-11-28T17:41:00Z",
};

const PERSONAL_MODULE: CatalogModule = {
  ...GLOBAL_MODULE,
  id: "MOD-PERSONAL",
  visibility: "personal",
  owner_user_id: "uid-1",
  curation_status: "private",
  title: "My Personal Deck",
};

describe("extractModuleIdFromPath", () => {
  it("extracts and decodes module IDs from module and manage-module routes", () => {
    expect(extractModuleIdFromPath("/modules/MOD-1")).toBe("MOD-1");
    expect(extractModuleIdFromPath("/create/modules/MOD%201")).toBe("MOD 1");
    expect(extractModuleIdFromPath("/create/modules/%E0%A4%A")).toBe("%E0%A4%A");
    expect(extractModuleIdFromPath("/catalog")).toBe("");
  });
});

describe("shellView", () => {
  it("maps pathnames to shell navigation views", () => {
    expect(shellView("/")).toBe("home");
    expect(shellView("/services")).toBe("services");
    expect(shellView("/create")).toBe("create");
    expect(shellView("/create/resources")).toBe("create");
    expect(shellView("/catalog")).toBe("catalog");
    expect(shellView("/modules/MOD-1")).toBe("catalog");
    expect(shellView("/resources/VOCAB-1/flashcards")).toBe("catalog");
  });
});

describe("headerFor", () => {
  it("resolves static, study-tool, and module titles", () => {
    expect(headerFor("/login", undefined)).toBe("Sign in");
    expect(headerFor("/create/resources/vocabulary", undefined)).toBe("New vocabulary");
    expect(headerFor("/resources/VOCAB-1/flashcards", undefined)).toBe("Flashcards");
    expect(headerFor("/resources/VOCAB-1/unknown", undefined)).toBe("Study");
    expect(headerFor("/modules/MOD-1", [GLOBAL_MODULE])).toBe("Cooking & Kitchen");
    expect(headerFor("/modules/MOD-1", undefined, GLOBAL_MODULE)).toBe("Cooking & Kitchen");
    expect(headerFor("/create/modules/MOD-PERSONAL", [GLOBAL_MODULE], PERSONAL_MODULE)).toBe(
      "My Personal Deck",
    );
    expect(headerFor("/create/modules/MOD-1", [GLOBAL_MODULE], GLOBAL_MODULE)).toBe(
      "Manage module",
    );
  });
});

describe("resolveLoginContext", () => {
  it("derives contextLabel and backLink for resource and module redirects", () => {
    expect(resolveLoginContext(undefined, [GLOBAL_MODULE])).toEqual({
      contextLabel: null,
      backLink: null,
    });
    expect(
      resolveLoginContext("/resources/VOCAB-1/flashcards?module=MOD-1", [GLOBAL_MODULE]),
    ).toEqual({
      contextLabel: "Flashcards · Cooking & Kitchen",
      backLink: { moduleId: "MOD-1", label: "Back to Cooking & Kitchen" },
    });
    expect(resolveLoginContext("/modules/MOD-1", [GLOBAL_MODULE])).toEqual({
      contextLabel: "Cooking & Kitchen",
      backLink: { moduleId: "MOD-1", label: "Back to Cooking & Kitchen" },
    });
  });
});
