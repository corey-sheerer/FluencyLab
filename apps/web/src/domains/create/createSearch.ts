export type CreateTab = "resources" | "modules";

export interface CreateSearch {
  tab: CreateTab;
  module?: string;
}

export interface CreateResourcesSearch {
  readonly module?: string;
}

export type LegacyCreateRedirect =
  | { readonly to: "/create" }
  | { readonly to: "/create/module" }
  | { readonly to: "/create/resources"; readonly module?: string };

const MODULE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function parseCreateTab(value: unknown): CreateTab {
  if (value === "modules" || value === "resources") {
    return value;
  }
  return "resources";
}

/**
 * Validates and trims a module ID from URL search input.
 * Returns `undefined` when the input is not a safe 1..128 character identifier.
 */
export function parseModuleId(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  if (!MODULE_ID_PATTERN.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

/**
 * Parses and sanitizes URL search parameters for the `/create` route.
 * Invalid `tab` values coerce to `"resources"`, and invalid `module` values
 * omit the `module` key entirely so TanStack Router keeps URLs clean.
 */
export function parseCreateSearch(raw: Record<string, unknown>): CreateSearch {
  const tab = parseCreateTab(raw.tab);
  const moduleId = parseModuleId(raw.module);
  if (moduleId === undefined) {
    return { tab };
  }
  return { tab, module: moduleId };
}

/**
 * Parses and sanitizes URL search parameters for `/create/resources`.
 * Omits the `module` key when absent or invalid.
 */
export function parseCreateResourcesSearch(
  raw: Record<string, unknown>,
): CreateResourcesSearch {
  const moduleId = parseModuleId(raw.module);
  if (moduleId === undefined) {
    return {};
  }
  return { module: moduleId };
}

/**
 * Resolves legacy `/create?tab=...&module=...` query strings into the new
 * dedicated `/create`, `/create/module`, or `/create/resources` route targets.
 * Returns `null` when neither `tab` nor `module` is present (avoiding redirect loops).
 */
export function resolveLegacyCreateRedirect(searchStr: string): LegacyCreateRedirect | null {
  const params = new URLSearchParams(searchStr);
  if (!params.has("tab") && !params.has("module")) {
    return null;
  }

  const rawTab = params.get("tab");
  const validModule = parseModuleId(params.get("module"));

  if (rawTab === "modules") {
    return { to: "/create/module" };
  }

  if (rawTab === "resources") {
    return validModule ? { to: "/create/resources", module: validModule } : { to: "/create/resources" };
  }

  if (validModule !== undefined) {
    return { to: "/create/resources", module: validModule };
  }

  return { to: "/create" };
}
