export type CreateTab = "resources" | "modules";

export interface CreateSearch {
  tab: CreateTab;
  module?: string;
}

const MODULE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function parseCreateTab(value: unknown): CreateTab {
  if (value === "modules" || value === "resources") {
    return value;
  }
  return "resources";
}

function parseModuleId(value: unknown): string | undefined {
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
