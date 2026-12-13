import { env } from "@/config/env";

export function resolveMediaUrl(path: string, baseUrl: string = env.VITE_MEDIA_BASE_URL): string | null {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (base.length === 0 || !URL.canParse(base)) {
    return null;
  }
  const relative = path.trim();
  if (
    relative.length === 0 ||
    relative.startsWith("/") ||
    relative.includes("\\") ||
    relative.includes("://") ||
    relative.split("/").includes("..")
  ) {
    return null;
  }
  return `${base}/${relative}`;
}
