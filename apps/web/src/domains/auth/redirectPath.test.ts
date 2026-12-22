import { describe, expect, it } from "vitest";

import {
  buildLoginRedirectSearch,
  buildLoginRedirectTarget,
  sanitizeRedirectPath,
} from "@/domains/auth/redirectPath";

describe("sanitizeRedirectPath", () => {
  it("preserves valid relative paths with query parameters and fragments", () => {
    expect(sanitizeRedirectPath("/")).toBe("/");
    expect(sanitizeRedirectPath("/study?module=MOD-001&mode=speak")).toBe("/study?module=MOD-001&mode=speak");
    expect(sanitizeRedirectPath("/modules/MOD-001#vocab")).toBe("/modules/MOD-001#vocab");
    expect(sanitizeRedirectPath("  /catalog?q=kitchen  ")).toBe("/catalog?q=kitchen");
    expect(sanitizeRedirectPath("/create/module")).toBe("/create/module");
    expect(sanitizeRedirectPath("/create/modules/MOD-A17C4E90B2D86F31")).toBe(
      "/create/modules/MOD-A17C4E90B2D86F31",
    );
    expect(sanitizeRedirectPath("/create/resources")).toBe("/create/resources");
    expect(sanitizeRedirectPath("/create/resources?module=MOD-A17C4E90B2D86F31")).toBe(
      "/create/resources?module=MOD-A17C4E90B2D86F31",
    );
    expect(sanitizeRedirectPath("/create?tab=modules")).toBe("/create?tab=modules");
  });

  it("rejects empty, external, protocol-relative, backslash, and script URLs", () => {
    expect(sanitizeRedirectPath(undefined)).toBe("/");
    expect(sanitizeRedirectPath(null)).toBe("/");
    expect(sanitizeRedirectPath("")).toBe("/");
    expect(sanitizeRedirectPath("   ")).toBe("/");
    expect(sanitizeRedirectPath("//evil.com/steal")).toBe("/");
    expect(sanitizeRedirectPath("///evil.com")).toBe("/");
    expect(sanitizeRedirectPath("https://evil.com/login")).toBe("/");
    expect(sanitizeRedirectPath("http://evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/foo\\bar")).toBe("/");
    expect(sanitizeRedirectPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeRedirectPath("study/MOD-1")).toBe("/");
    expect(sanitizeRedirectPath("/..//evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/a/..//evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/a/../..//evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/.%2e//evil.com")).toBe("/");
  });

  it("rejects control characters and /login self-redirect loops", () => {
    expect(sanitizeRedirectPath("/study\nLocation: https://evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/study\r\n")).toBe("/");
    expect(sanitizeRedirectPath("/study\u0000")).toBe("/");
    expect(sanitizeRedirectPath("/login")).toBe("/");
    expect(sanitizeRedirectPath("/login/")).toBe("/");
    expect(sanitizeRedirectPath("/login?redirect=%2Fstudy")).toBe("/");
    expect(sanitizeRedirectPath("/login/callback?code=1")).toBe("/");
    expect(sanitizeRedirectPath("/login-help")).toBe("/login-help");
  });
});

describe("buildLoginRedirect helpers", () => {
  it("builds a sanitized redirect target and encoded search string", () => {
    expect(buildLoginRedirectTarget("/study", "?module=MOD-1")).toBe("/study?module=MOD-1");
    expect(buildLoginRedirectSearch("/study", "?module=MOD-1")).toBe(
      "?redirect=%2Fstudy%3Fmodule%3DMOD-1",
    );
    expect(buildLoginRedirectSearch("/login", "?redirect=%2Fstudy")).toBe("");
    expect(buildLoginRedirectSearch("/", "")).toBe("");
  });
});
