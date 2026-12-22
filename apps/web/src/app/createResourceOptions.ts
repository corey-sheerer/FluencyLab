import { resourceTypeIcon, resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import { studyLaunchesFor } from "@/domains/catalog/studyLaunches";
import type { CreateResourceOption, CreateResourceType } from "@/domains/create/types";

const RESOURCE_TYPE_ORDER: readonly CreateResourceType[] = [
  "vocabulary",
  "song",
  "recipe",
  "story",
  "lesson",
  "exercise_set",
];

type CreateResourceSpec = Omit<CreateResourceOption, "resourceType" | "label" | "icon">;

const RESOURCE_SPECS = {
  vocabulary: {
    summary: "Lexemes, disambiguated senses, frequency tags, and seed example sentences.",
    badge: "Available",
    isPrimary: true,
    isAvailable: true,
    placeholderNote:
      "Create a vocabulary resource from flat or wrapped JSON — save standalone to My Library or attach it directly to a Module.",
    studyTools: studyLaunchesFor("vocabulary").map(({ id, label, icon, ready }) => ({
      id,
      label,
      icon,
      ready,
    })),
  },
  song: {
    summary: "Parsed lyrics, line translations, and extracted vocabulary from the song.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote:
      "Song authoring and Spanish text extraction are coming soon — standalone or linked to a Module.",
    studyTools: [
      { id: "lyric-reader", label: "Read lyrics", icon: "lucide:music", ready: false },
      { id: "flashcards", label: "Flashcards", icon: "lucide:layers", ready: false },
      { id: "story", label: "Short story", icon: "lucide:book-open", ready: false },
    ],
  },
  recipe: {
    summary: "Ingredients, cooking steps, and kitchen vocabulary extracted from the recipe.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote:
      "Recipe authoring and ingredient vocabulary extraction are coming soon — standalone or linked to a Module.",
    studyTools: [
      { id: "recipe-steps", label: "Follow steps", icon: "lucide:cooking-pot", ready: false },
      { id: "flashcards", label: "Flashcards", icon: "lucide:layers", ready: false },
      { id: "story", label: "Short story", icon: "lucide:book-open", ready: false },
    ],
  },
  story: {
    summary: "Graded narrative passages and vocabulary extracted from the story.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote:
      "Story authoring and prose vocabulary extraction are coming soon — standalone or linked to a Module.",
    studyTools: [
      { id: "story-reader", label: "Read story", icon: "lucide:book-open", ready: false },
      { id: "flashcards", label: "Flashcards", icon: "lucide:layers", ready: false },
      { id: "story", label: "Short story", icon: "lucide:sparkles", ready: false },
    ],
  },
  lesson: {
    summary: "Guided grammar and usage explanations tied to a topic.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote:
      "Guided lesson authoring is coming soon — standalone or linked to a Module.",
    studyTools: [
      { id: "guided-lesson", label: "Guided lesson", icon: "lucide:graduation-cap", ready: false },
      { id: "flashcards", label: "Flashcards", icon: "lucide:layers", ready: false },
      { id: "story", label: "Short story", icon: "lucide:book-open", ready: false },
    ],
  },
  exercise_set: {
    summary: "Targeted cloze items, conjugation drills, and quizzes.",
    badge: "Coming soon",
    isAvailable: false,
    placeholderNote:
      "Exercise set authoring for drills and quizzes is coming soon — standalone or linked to a Module.",
    studyTools: [
      { id: "drills-quizzes", label: "Drills & quizzes", icon: "lucide:list-checks", ready: false },
    ],
  },
} satisfies Record<CreateResourceType, CreateResourceSpec>;

export const CREATE_RESOURCE_OPTIONS: readonly CreateResourceOption[] = RESOURCE_TYPE_ORDER.map(
  (resourceType) => {
    const spec = RESOURCE_SPECS[resourceType];
    return {
      resourceType,
      label: resourceTypeLabel(resourceType),
      icon: resourceTypeIcon(resourceType),
      ...spec,
    };
  },
);
