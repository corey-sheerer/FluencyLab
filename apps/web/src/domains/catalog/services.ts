import type { PermissiveIconName } from "@/components/ui/icon-allowlist";

export interface ParsingSource {
  id: string;
  label: string;
  detail: string;
  icon: PermissiveIconName;
}

export const PARSING_SOURCES: readonly ParsingSource[] = [
  {
    id: "lyrics",
    label: "Lyrics",
    detail: "A song becomes a lyric resource and a vocabulary list of the words in it.",
    icon: "lucide:music",
  },
  {
    id: "recipe",
    label: "Recipe",
    detail: "Ingredients and steps become a recipe resource and a vocabulary list.",
    icon: "lucide:cooking-pot",
  },
  {
    id: "story",
    label: "Short stories",
    detail: "Prose becomes a story resource and a vocabulary list of the words in it.",
    icon: "lucide:book-open",
  },
];

const RESOURCE_LABELS: Record<string, string> = {
  vocabulary: "Vocabulary",
  recipe: "Recipe",
  song_lyrics: "Lyrics",
  exercise_set: "Exercises",
  story: "Short story",
  lesson: "Lesson",
};

const RESOURCE_ICONS: Record<string, PermissiveIconName> = {
  vocabulary: "lucide:library",
  recipe: "lucide:cooking-pot",
  song_lyrics: "lucide:music",
  exercise_set: "lucide:list-checks",
  story: "lucide:book-open",
  lesson: "lucide:graduation-cap",
};

export function resourceTypeLabel(resourceType: string): string {
  return RESOURCE_LABELS[resourceType] ?? resourceType;
}

export function resourceTypeIcon(resourceType: string): PermissiveIconName {
  return RESOURCE_ICONS[resourceType] ?? "lucide:file-text";
}
