import type { ComponentType } from "react";

import { FlashcardsPage } from "@/domains/study/components/FlashcardsPage";
import type { StudySense, StudySubtopic } from "@/domains/study/studySense";

export interface StudyToolProps {
  title: string;
  senses: readonly StudySense[];
  subtopics?: readonly StudySubtopic[];
  pending: boolean;
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
  backLabel?: string;
}

export interface StudyTool {
  id: string;
  title: string;
  Page: ComponentType<StudyToolProps>;
}

export const studyTools: Readonly<Record<string, StudyTool>> = {
  flashcards: {
    id: "flashcards",
    title: "Flashcards",
    Page: FlashcardsPage,
  },
};
