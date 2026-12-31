import { describe, expect, it } from "vitest";

import { isPermissiveIconName } from "@/components/ui/icon-allowlist";
import {
  MAX_VOCABULARY_JSON_BYTES,
  parseAndValidateVocabularyJson,
} from "@/domains/catalog/vocabularyJson";
import {
  VOCABULARY_EXAMPLE_JSON,
  VOCABULARY_TEMPLATE_JSON,
} from "@/domains/catalog/vocabularyJsonTemplates";
import { mapVocabularyServerErrors } from "@/domains/catalog/vocabularyServerErrors";
import { ApiRequestError } from "@/lib/http/errors";

const LEX_1 = "LEX-0000000000000001";
const LEX_2 = "LEX-0000000000000002";
const SENSE_1 = "SENSE-0000000000000001";
const SENSE_2 = "SENSE-0000000000000002";
const SUB_1 = "SUB-0000000000000001";
const SUB_2 = "SUB-0000000000000002";

function makeMinimalItem(term: string) {
  return {
    term,
    part_of_speech: "noun",
    senses: [
      {
        translation: `translation for ${term}`,
        definition: `definition for ${term}`,
      },
    ],
  };
}

describe("vocabularyJson", () => {
  it("parses VOCABULARY_EXAMPLE_JSON and VOCABULARY_TEMPLATE_JSON as valid flat inputs with allowlisted icons", () => {
    const exampleResult = parseAndValidateVocabularyJson(VOCABULARY_EXAMPLE_JSON);
    expect(exampleResult.status).toBe("valid");
    if (exampleResult.status !== "valid") return;

    expect(exampleResult.inputFormat).toBe("flat");
    expect(exampleResult.preview).toEqual({
      title: "Coffee Shop Essentials",
      language: "es",
      cefrLevel: "A1",
      visualIcon: "lucide:coffee",
      termCount: 4,
      senseCount: 5,
      subtopicCount: 0,
      previewTerms: ["el café", "pedir", "la taza", "la cuenta"],
      remainingTermCount: 0,
    });
    expect(isPermissiveIconName(exampleResult.payload.visual_icon)).toBe(true);
    for (const item of exampleResult.payload.body.items) {
      for (const sense of item.senses) {
        expect(isPermissiveIconName(sense.visual_icon ?? "")).toBe(true);
      }
    }

    const templateResult = parseAndValidateVocabularyJson(VOCABULARY_TEMPLATE_JSON);
    expect(templateResult.status).toBe("valid");
    if (templateResult.status !== "valid") return;

    expect(templateResult.inputFormat).toBe("flat");
    expect(templateResult.preview.termCount).toBe(1);
    expect(templateResult.preview.senseCount).toBe(1);
    expect(templateResult.preview.subtopicCount).toBe(0);
    expect(isPermissiveIconName(templateResult.payload.visual_icon)).toBe(true);
    for (const item of templateResult.payload.body.items) {
      for (const sense of item.senses) {
        expect(isPermissiveIconName(sense.visual_icon ?? "")).toBe(true);
      }
    }
  });

  it("normalizes omitted optional fields on minimal flat JSON", () => {
    const raw = JSON.stringify({
      title: "  Kitchen Basics  ",
      items: [makeMinimalItem("la cuchara")],
    });

    const result = parseAndValidateVocabularyJson(raw);
    expect(result.status).toBe("valid");
    if (result.status !== "valid") return;

    expect(result.inputFormat).toBe("flat");
    expect(result.payload).toEqual({
      resource_type: "vocabulary",
      title: "Kitchen Basics",
      language: "es",
      cefr_level: null,
      visual_icon: "lucide:library",
      body: {
        items: [
          {
            term: "la cuchara",
            part_of_speech: "noun",
            senses: [
              {
                context_tag: "general",
                translation: "translation for la cuchara",
                definition: "definition for la cuchara",
                frequency: "standard",
                visual_icon: "lucide:book-open",
                seed_examples: [],
              },
            ],
          },
        ],
      },
    });
    expect(result.preview).toEqual({
      title: "Kitchen Basics",
      language: "es",
      cefrLevel: null,
      visualIcon: "lucide:library",
      termCount: 1,
      senseCount: 1,
      subtopicCount: 0,
      previewTerms: ["la cuchara"],
      remainingTermCount: 0,
    });
  });

  it("accepts full flat JSON with explicit IDs and subtopics, and wrapped wire JSON", () => {
    const fullFlatRaw = JSON.stringify({
      title: "Cafe Phrases",
      language: "es-MX",
      cefr_level: "B1",
      visual_icon: "lucide:coffee",
      items: [
        {
          lexeme_id: LEX_1,
          term: "el café",
          part_of_speech: "noun",
          senses: [
            {
              sense_id: SENSE_1,
              context_tag: "beverage",
              translation: "coffee",
              definition: "A hot drink.",
              frequency: "common",
              visual_icon: "lucide:coffee",
              seed_examples: [{ target: "Un café, por favor.", english: "A coffee, please." }],
            },
          ],
        },
      ],
      subtopics: [
        {
          subtopic_id: SUB_1,
          title: "Drinks",
          sense_ids: [SENSE_1],
        },
      ],
    });

    const flatResult = parseAndValidateVocabularyJson(fullFlatRaw);
    expect(flatResult.status).toBe("valid");
    if (flatResult.status !== "valid") return;
    expect(flatResult.inputFormat).toBe("flat");
    expect(flatResult.preview.subtopicCount).toBe(1);
    expect(flatResult.payload.body.subtopics?.[0]?.subtopic_id).toBe(SUB_1);

    const wrappedRaw = JSON.stringify({
      resource_type: "vocabulary",
      title: "Wrapped Set",
      language: "es",
      cefr_level: "A2",
      visual_icon: "lucide:book-open",
      body: {
        items: [makeMinimalItem("el libro")],
      },
    });

    const wrappedResult = parseAndValidateVocabularyJson(wrappedRaw);
    expect(wrappedResult.status).toBe("valid");
    if (wrappedResult.status !== "valid") return;
    expect(wrappedResult.inputFormat).toBe("wrapped");
    expect(wrappedResult.payload.title).toBe("Wrapped Set");
    expect(wrappedResult.preview.cefrLevel).toBe("A2");
  });

  it("returns empty status for blank or whitespace-only input", () => {
    expect(parseAndValidateVocabularyJson("")).toEqual({ status: "empty" });
    expect(parseAndValidateVocabularyJson("   \n\t  ")).toEqual({ status: "empty" });
  });

  it("rejects syntax errors and non-object roots", () => {
    const syntax = parseAndValidateVocabularyJson("{ invalid json");
    expect(syntax.status).toBe("invalid");
    if (syntax.status === "invalid") {
      expect(syntax.issues[0]?.path).toBe("json");
    }

    for (const nonObject of ["[]", '"hello"', "null", "42"]) {
      const result = parseAndValidateVocabularyJson(nonObject);
      expect(result.status).toBe("invalid");
      if (result.status === "invalid") {
        expect(result.issues[0]?.path).toBe("json");
      }
    }
  });

  it("enforces the 512 KiB limit using UTF-8 byte length for multi-byte Spanish characters", () => {
    const prefix = '{"title":"Ñ","items":[{"term":"';
    const suffix = '","part_of_speech":"noun","senses":[{"translation":"a","definition":"b"}]}]}';
    const paddingByteBudget = MAX_VOCABULARY_JSON_BYTES - prefix.length - suffix.length + 10;
    // "é" is 1 UTF-16 code unit (raw.length) but 2 UTF-8 bytes.
    const multiByteCharCount = Math.ceil(paddingByteBudget / 2);
    const raw = `${prefix}${"é".repeat(multiByteCharCount)}${suffix}`;

    expect(raw.length).toBeLessThan(MAX_VOCABULARY_JSON_BYTES);
    const result = parseAndValidateVocabularyJson(raw);

    expect(result.status).toBe("invalid");
    if (result.status === "invalid") {
      expect(result.byteLength).toBeGreaterThan(MAX_VOCABULARY_JSON_BYTES);
      expect(result.issues[0]?.message).toContain("512 KiB");
    }
  });

  it("rejects when wrapped wire payload exceeds 512 KiB even if raw flat input is just under", () => {
    const prefix = '{"title":"A","items":[{"term":"';
    const suffix = '","part_of_speech":"noun","senses":[{"translation":"a","definition":"b"}]}]}';
    const targetRawBytes = MAX_VOCABULARY_JSON_BYTES - 10;
    const raw = `${prefix}${"a".repeat(targetRawBytes - prefix.length - suffix.length)}${suffix}`;

    expect(new TextEncoder().encode(raw).length).toBeLessThanOrEqual(MAX_VOCABULARY_JSON_BYTES);
    const result = parseAndValidateVocabularyJson(raw);
    expect(result.status).toBe("invalid");
    if (result.status === "invalid") {
      expect(result.issues[0]?.message).toContain("512 KiB");
    }
  });

  it("rejects unknown and spoofed envelope fields in both flat and wrapped formats", () => {
    const spoofedFields = [
      "id",
      "visibility",
      "owner_user_id",
      "schema_version",
      "curation_status",
      "updated_at",
      "visual_asset",
    ];

    for (const field of spoofedFields) {
      const flatRes = parseAndValidateVocabularyJson(
        JSON.stringify({
          title: "Test",
          [field]: "spoofed",
          items: [makeMinimalItem("hola")],
        }),
      );
      expect(flatRes.status).toBe("invalid");
      if (flatRes.status === "invalid") {
        expect(flatRes.issues.some((issue) => issue.path === field)).toBe(true);
      }

      const wrappedRes = parseAndValidateVocabularyJson(
        JSON.stringify({
          resource_type: "vocabulary",
          title: "Test",
          [field]: "spoofed",
          body: { items: [makeMinimalItem("hola")] },
        }),
      );
      expect(wrappedRes.status).toBe("invalid");
      if (wrappedRes.status === "invalid") {
        expect(wrappedRes.issues.some((issue) => issue.path === field)).toBe(true);
      }
    }

    const mixedRootRes = parseAndValidateVocabularyJson(
      JSON.stringify({
        resource_type: "vocabulary",
        title: "Mixed",
        body: { items: [makeMinimalItem("hola")] },
        items: [makeMinimalItem("hola")],
      }),
    );
    expect(mixedRootRes.status).toBe("invalid");
    if (mixedRootRes.status === "invalid") {
      expect(mixedRootRes.issues.some((issue) => issue.path === "items")).toBe(true);
    }

    const senseVisualAssetRes = parseAndValidateVocabularyJson(
      JSON.stringify({
        title: "Test",
        items: [
          {
            term: "hola",
            part_of_speech: "other",
            senses: [
              {
                translation: "hello",
                definition: "A greeting.",
                visual_asset: {
                  path: "foo.png",
                  concept_key: "foo",
                  alt: "foo",
                  style_version: "1",
                },
              },
            ],
          },
        ],
      }),
    );
    expect(senseVisualAssetRes.status).toBe("invalid");
    if (senseVisualAssetRes.status === "invalid") {
      expect(
        senseVisualAssetRes.issues.some(
          (issue) => issue.path === "items[0].senses[0].visual_asset",
        ),
      ).toBe(true);
    }
  });

  it("reports missing required fields and invalid seed_examples entries", () => {
    const missingRootFields = parseAndValidateVocabularyJson(JSON.stringify({}));
    expect(missingRootFields.status).toBe("invalid");
    if (missingRootFields.status === "invalid") {
      const paths = missingRootFields.issues.map((issue) => issue.path);
      expect(paths).toContain("title");
      expect(paths).toContain("items");
    }

    const missingNestedFields = parseAndValidateVocabularyJson(
      JSON.stringify({
        title: "Broken",
        items: [
          {
            senses: [
              {
                seed_examples: [{ target: "   ", english: "" }],
              },
            ],
          },
        ],
      }),
    );
    expect(missingNestedFields.status).toBe("invalid");
    if (missingNestedFields.status === "invalid") {
      const paths = missingNestedFields.issues.map((issue) => issue.path);
      expect(paths).toContain("items[0].term");
      expect(paths).toContain("items[0].part_of_speech");
      expect(paths).toContain("items[0].senses[0].translation");
      expect(paths).toContain("items[0].senses[0].definition");
      expect(paths).toContain("items[0].senses[0].seed_examples[0].target");
      expect(paths).toContain("items[0].senses[0].seed_examples[0].english");
    }
  });

  it("accepts empty, omitted, and null seed_examples and normalizes all to []", () => {
    const raw = JSON.stringify({
      title: "Seed Example Variants",
      items: [
        {
          term: "uno",
          part_of_speech: "noun",
          senses: [
            { translation: "one", definition: "First" },
            { translation: "one", definition: "Empty array", seed_examples: [] },
            { translation: "one", definition: "Null field", seed_examples: null },
          ],
        },
      ],
    });

    const result = parseAndValidateVocabularyJson(raw);
    expect(result.status).toBe("valid");
    if (result.status !== "valid") return;

    const senses = result.payload.body.items[0]?.senses ?? [];
    expect(senses).toHaveLength(3);
    for (const sense of senses) {
      expect(sense.seed_examples).toEqual([]);
    }
  });

  it("enforces cross-field ID uniqueness and subtopic sense_id references", () => {
    const dupLexeme = parseAndValidateVocabularyJson(
      JSON.stringify({
        title: "Dup Lexeme",
        items: [
          { ...makeMinimalItem("uno"), lexeme_id: LEX_1 },
          { ...makeMinimalItem("dos"), lexeme_id: LEX_1 },
        ],
      }),
    );
    expect(dupLexeme.status).toBe("invalid");
    if (dupLexeme.status === "invalid") {
      expect(dupLexeme.issues[0]?.path).toBe("items[1].lexeme_id");
    }

    const dupSense = parseAndValidateVocabularyJson(
      JSON.stringify({
        title: "Dup Sense",
        items: [
          {
            lexeme_id: LEX_1,
            term: "uno",
            part_of_speech: "noun",
            senses: [{ sense_id: SENSE_1, translation: "one", definition: "First" }],
          },
          {
            lexeme_id: LEX_2,
            term: "dos",
            part_of_speech: "noun",
            senses: [{ sense_id: SENSE_1, translation: "two", definition: "Second" }],
          },
        ],
      }),
    );
    expect(dupSense.status).toBe("invalid");
    if (dupSense.status === "invalid") {
      expect(dupSense.issues[0]?.path).toBe("items[1].senses[0].sense_id");
    }

    const dupSubtopic = parseAndValidateVocabularyJson(
      JSON.stringify({
        title: "Dup Subtopic",
        items: [
          {
            term: "uno",
            part_of_speech: "noun",
            senses: [{ sense_id: SENSE_1, translation: "one", definition: "First" }],
          },
        ],
        subtopics: [
          { subtopic_id: SUB_1, title: "A", sense_ids: [SENSE_1] },
          { subtopic_id: SUB_1, title: "B", sense_ids: [SENSE_1] },
        ],
      }),
    );
    expect(dupSubtopic.status).toBe("invalid");
    if (dupSubtopic.status === "invalid") {
      expect(dupSubtopic.issues[0]?.path).toBe("subtopics[1].subtopic_id");
    }

    const dupSenseInSubtopic = parseAndValidateVocabularyJson(
      JSON.stringify({
        title: "Dup Sense In Subtopic",
        items: [
          {
            term: "uno",
            part_of_speech: "noun",
            senses: [{ sense_id: SENSE_1, translation: "one", definition: "First" }],
          },
        ],
        subtopics: [{ subtopic_id: SUB_2, title: "A", sense_ids: [SENSE_1, SENSE_1] }],
      }),
    );
    expect(dupSenseInSubtopic.status).toBe("invalid");
    if (dupSenseInSubtopic.status === "invalid") {
      expect(dupSenseInSubtopic.issues[0]?.path).toContain("subtopics[0].sense_ids");
    }

    const danglingSubtopicRef = parseAndValidateVocabularyJson(
      JSON.stringify({
        title: "Dangling Ref",
        items: [makeMinimalItem("uno")],
        subtopics: [{ title: "A", sense_ids: [SENSE_2] }],
      }),
    );
    expect(danglingSubtopicRef.status).toBe("invalid");
    if (danglingSubtopicRef.status === "invalid") {
      expect(danglingSubtopicRef.issues[0]?.path).toBe("subtopics[0].sense_ids[0]");
      expect(danglingSubtopicRef.issues[0]?.message).toContain("explicit sense_id");
    }
  });

  it("truncates previewTerms to 5 items and reports remainingTermCount", () => {
    const raw = JSON.stringify({
      title: "Seven Terms",
      items: ["uno", "dos", "tres", "cuatro", "cinco", "seis", "siete"].map(makeMinimalItem),
    });

    const result = parseAndValidateVocabularyJson(raw);
    expect(result.status).toBe("valid");
    if (result.status !== "valid") return;

    expect(result.preview.termCount).toBe(7);
    expect(result.preview.senseCount).toBe(7);
    expect(result.preview.previewTerms).toEqual(["uno", "dos", "tres", "cuatro", "cinco"]);
    expect(result.preview.remainingTermCount).toBe(2);
  });

  it("maps server errors cleanly for 422 (flat vs wrapped), 413, 401, 500, and unknown errors", () => {
    const err422 = new ApiRequestError({
      status: 422,
      title: "Unprocessable Entity",
      detail: "Validation failed.",
      error_code: "validation_failed",
      errors: {
        title: "must be 120 characters or fewer",
        "body.items[0].term": "must be provided",
      },
    });

    expect(mapVocabularyServerErrors(err422, "flat")).toEqual({
      summary: "Validation failed.",
      fieldIssues: [
        { path: "title", message: "must be 120 characters or fewer" },
        { path: "items[0].term", message: "must be provided" },
      ],
    });

    expect(mapVocabularyServerErrors(err422, "wrapped")).toEqual({
      summary: "Validation failed.",
      fieldIssues: [
        { path: "title", message: "must be 120 characters or fewer" },
        { path: "body.items[0].term", message: "must be provided" },
      ],
    });

    const err413 = new ApiRequestError({
      status: 413,
      title: "Payload Too Large",
      detail: "request body must not be larger than 512 KiB",
      error_code: "payload_too_large",
    });
    expect(mapVocabularyServerErrors(err413, "flat")).toEqual({
      summary: "request body must not be larger than 512 KiB",
      fieldIssues: [],
    });

    const err401 = new ApiRequestError({
      status: 401,
      title: "Unauthorized",
      detail: "authentication required",
      error_code: "unauthorized",
    });
    const mapped401 = mapVocabularyServerErrors(err401);
    expect(mapped401.summary.toLowerCase()).toContain("session");
    expect(mapped401.fieldIssues).toEqual([]);

    const err500 = new ApiRequestError({
      status: 500,
      title: "Internal Server Error",
      detail: "Something went wrong on the server.",
      error_code: "internal_error",
    });
    expect(mapVocabularyServerErrors(err500)).toEqual({
      summary: "Something went wrong on the server.",
      fieldIssues: [],
    });

    const unknownMapped = mapVocabularyServerErrors(new Error("ECONNRESET"));
    expect(unknownMapped.fieldIssues).toEqual([]);
    expect(unknownMapped.summary).not.toContain("ECONNRESET");
  });
});
