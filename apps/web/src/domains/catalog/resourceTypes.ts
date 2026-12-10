import type { PermissiveIconName } from "@/components/ui/icon-allowlist";

const RESOURCE_LABELS: Record<string, string> = {
  vocabulary: "Vocabulary",
  song: "Lyrics",
  recipe: "Recipe",
  story: "Short story",
  lesson: "Lesson",
  exercise_set: "Exercises",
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
