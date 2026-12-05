import type { VocabularyResource } from "@/domains/catalog/schemas";
import type { StudySense } from "@/domains/study/studySense";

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
        frequency: sense.frequency,
      };
    }),
  );
}
