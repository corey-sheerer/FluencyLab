function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

const APP_ORIGIN = "https://app.invalid";

export function sanitizeRedirectPath(raw: string | null | undefined): string {
  if (typeof raw !== "string" || hasControlCharacters(raw)) {
    return "/";
  }
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return "/";
  }

  const queryIndex = trimmed.indexOf("?");
  const hashIndex = trimmed.indexOf("#");
  const boundary = Math.min(
    queryIndex === -1 ? trimmed.length : queryIndex,
    hashIndex === -1 ? trimmed.length : hashIndex,
  );
  if (trimmed.slice(0, boundary).includes("\\")) {
    return "/";
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, APP_ORIGIN);
  } catch {
    return "/";
  }

  if (parsed.origin !== APP_ORIGIN || parsed.protocol !== "https:") {
    return "/";
  }

  if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) {
    return "/";
  }

  if (parsed.pathname === "/login" || parsed.pathname.startsWith("/login/")) {
    return "/";
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

export function buildLoginRedirectTarget(pathname: string, search = ""): string {
  return sanitizeRedirectPath(`${pathname}${search}`);
}

export function buildLoginRedirectSearch(pathname: string, search = ""): string {
  const target = buildLoginRedirectTarget(pathname, search);
  if (target === "/") {
    return "";
  }
  return `?redirect=${encodeURIComponent(target)}`;
}
