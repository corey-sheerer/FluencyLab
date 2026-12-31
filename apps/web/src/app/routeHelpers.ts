import { studyTools } from "@/app/studyTools";
import type { AppView } from "@/components/layout/AppShell";
import type { SignInBackLink } from "@/domains/auth/components/SignInPanel";
import { sanitizeRedirectPath } from "@/domains/auth/redirectPath";
import type { CatalogModule } from "@/domains/catalog/schemas";

export function extractModuleIdFromPath(pathname: string): string {
  const segments = pathname.split("/");
  let rawId = "";
  if (segments[1] === "modules" && segments[2]) {
    rawId = segments[2];
  } else if (segments[1] === "create" && segments[2] === "modules" && segments[3]) {
    rawId = segments[3];
  }
  if (!rawId) {
    return "";
  }
  try {
    return decodeURIComponent(rawId);
  } catch {
    return rawId;
  }
}

export function shellView(pathname: string): AppView {
  if (pathname.startsWith("/services")) {
    return "services";
  }
  if (pathname === "/create" || pathname.startsWith("/create/")) {
    return "create";
  }
  if (
    pathname.startsWith("/catalog") ||
    pathname.startsWith("/modules/") ||
    pathname.startsWith("/resources/")
  ) {
    return "catalog";
  }
  return "home";
}

export function headerFor(
  pathname: string,
  modules: readonly CatalogModule[] | undefined,
  activeModule: CatalogModule | null = null,
): string | null {
  if (pathname.startsWith("/login")) {
    return "Sign in";
  }
  if (pathname === "/create/module") {
    return "New module";
  }
  if (pathname.startsWith("/create/modules/")) {
    return activeModule?.visibility === "personal" ? activeModule.title : "Manage module";
  }
  if (pathname === "/create/resources") {
    return "New resource";
  }
  if (pathname === "/create/resources/vocabulary") {
    return "New vocabulary";
  }
  if (pathname === "/create") {
    return "Create";
  }
  if (pathname.startsWith("/modules/")) {
    const moduleId = extractModuleIdFromPath(pathname);
    return (
      activeModule?.title ??
      modules?.find((module) => module.id === moduleId)?.title ??
      null
    );
  }
  if (pathname.startsWith("/resources/")) {
    const toolId = pathname.split("/")[3] ?? "";
    return studyTools[toolId]?.title ?? "Study";
  }
  return null;
}

export function resolveLoginContext(
  redirect: string | undefined,
  modules: readonly CatalogModule[] | undefined,
): { contextLabel: string | null; backLink: SignInBackLink | null } {
  const sanitized = sanitizeRedirectPath(redirect);
  if (sanitized === "/") {
    return { contextLabel: null, backLink: null };
  }

  const parsed = new URL(sanitized, "https://app.invalid");
  if (parsed.pathname.startsWith("/resources/")) {
    const toolId = parsed.pathname.split("/")[3] ?? "";
    const toolTitle = toolId ? studyTools[toolId]?.title : undefined;
    const moduleId = parsed.searchParams.get("module") ?? "";
    const module = moduleId ? modules?.find((item) => item.id === moduleId) : undefined;
    const parts = [toolTitle, module?.title].filter((part): part is string => Boolean(part));
    return {
      contextLabel: parts.length > 0 ? parts.join(" · ") : null,
      backLink: module ? { moduleId: module.id, label: `Back to ${module.title}` } : null,
    };
  }

  if (parsed.pathname.startsWith("/modules/")) {
    const moduleId = extractModuleIdFromPath(parsed.pathname);
    const module = moduleId ? modules?.find((item) => item.id === moduleId) : undefined;
    return {
      contextLabel: module?.title ?? null,
      backLink: module ? { moduleId: module.id, label: `Back to ${module.title}` } : null,
    };
  }

  return { contextLabel: null, backLink: null };
}
