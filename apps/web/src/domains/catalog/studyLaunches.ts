import type { PermissiveIconName } from "@/components/ui/icon-allowlist";

export interface StudyLaunch {
  id: string;
  label: string;
  detail: string;
  icon: PermissiveIconName;
  ready: boolean;
}

const vocabularyLaunches: readonly StudyLaunch[] = [
  {
    id: "flashcards",
    label: "Flashcards",
    detail: "Review the term, its sense, and the translation. Speaking and typing are variations of this mode.",
    icon: "lucide:layers",
    ready: true,
  },
  {
    id: "story",
    label: "Story",
    detail: "A later feature. Read a short story written from the words in this list.",
    icon: "lucide:book-open",
    ready: false,
  },
];

const launchesByResourceType: Record<string, readonly StudyLaunch[]> = {
  vocabulary: vocabularyLaunches,
};

export function studyLaunchesFor(resourceType: string): readonly StudyLaunch[] {
  return launchesByResourceType[resourceType] ?? [];
}
