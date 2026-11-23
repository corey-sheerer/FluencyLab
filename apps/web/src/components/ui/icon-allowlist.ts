const PERMISSIVE_ICON_PREFIXES = ["lucide", "tabler", "fluent-emoji-flat", "noto", "phosphor"] as const;

export type PermissiveIconPrefix = (typeof PERMISSIVE_ICON_PREFIXES)[number];

export type PermissiveIconName = `${PermissiveIconPrefix}:${string}`;

const FALLBACK_ICON = "lucide:sparkles" satisfies PermissiveIconName;

const PERMISSIVE_ICON_PATTERN = new RegExp(
  `^(${PERMISSIVE_ICON_PREFIXES.join("|")}):[a-z0-9]+(?:-[a-z0-9]+)*$`,
);

export function isPermissiveIconName(icon: string): icon is PermissiveIconName {
  return PERMISSIVE_ICON_PATTERN.test(icon);
}

export function resolvePermissiveIcon(icon: string): PermissiveIconName {
  if (isPermissiveIconName(icon)) {
    return icon;
  }
  return FALLBACK_ICON;
}
