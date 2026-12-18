import type { VocabularyResource } from "@/domains/catalog/schemas";
import type { StudySense, StudySubtopic, StudyVisualAsset } from "@/domains/study/studySense";

export function studySensesFromVocabulary(resource: VocabularyResource): StudySense[] {
  return resource.body.items.flatMap((item) =>
    item.senses.map((sense) => {
      const example = sense.seed_examples[0];
      return {
        senseId: sense.sense_id,
        term: item.term,
        partOfSpeech: item.part_of_speech,
        translation: sense.translation,
        definition: sense.definition,
        exampleTarget: example?.target ?? null,
        exampleEnglish: example?.english ?? null,
        icon: sense.visual_icon,
        visualAsset: studyVisualAsset(sense.visual_asset),
        frequency: sense.frequency,
      };
    }),
  );
}

export function studySubtopicsFromVocabulary(resource: VocabularyResource): StudySubtopic[] {
  return (resource.body.subtopics ?? []).map((subtopic) => ({
    subtopicId: subtopic.subtopic_id,
    title: subtopic.title,
    senseIds: subtopic.sense_ids,
  }));
}

function studyVisualAsset(
  asset: { path: string; concept_key: string; alt: string; style_version: string } | null | undefined,
): StudyVisualAsset | null {
  if (!asset) {
    return null;
  }
  return {
    path: asset.path,
    conceptKey: asset.concept_key,
    alt: asset.alt,
    styleVersion: asset.style_version,
  };
}
