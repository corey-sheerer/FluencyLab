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
