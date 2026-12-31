import {
  isPermissiveIconName,
  type PermissiveIconName,
} from "@/components/ui/icon-allowlist";

const RESOURCE_LABELS: Record<string, string> = {
  vocabulary: "Vocabulary",
  song: "Song",
  recipe: "Recipe",
  story: "Story",
  lesson: "Lesson",
  exercise_set: "Exercise Set",
};

const RESOURCE_ICONS: Record<string, PermissiveIconName> = {
  vocabulary: "lucide:library",
  song: "lucide:music",
  recipe: "lucide:cooking-pot",
  story: "lucide:book-open",
  lesson: "lucide:graduation-cap",
  exercise_set: "lucide:list-checks",
};

export function resourceTypeLabel(resourceType: string): string {
  return RESOURCE_LABELS[resourceType] ?? resourceType;
}

export function resourceTypeIcon(resourceType: string): PermissiveIconName {
  return RESOURCE_ICONS[resourceType] ?? "lucide:file-text";
}

/**
 * Resolves the display icon for a resource, preferring its validated custom
 * `visual_icon` and falling back to the canonical `resourceTypeIcon`.
 */
export function resolveResourceIcon(resource: {
  readonly resource_type: string;
  readonly visual_icon?: string | null;
}): PermissiveIconName {
  if (typeof resource.visual_icon === "string" && isPermissiveIconName(resource.visual_icon)) {
    return resource.visual_icon;
  }
  return resourceTypeIcon(resource.resource_type);
}
