import { z } from "zod";

import { DEFAULT_RESOURCE_ICON } from "@/domains/catalog/catalogIcons";
import {
  createVocabularyBodySchema,
  createVocabularyResourceRequestSchema,
  type CEFRLevel,
  type CreateVocabularyResourcePayload,
} from "@/domains/catalog/schemas";
import { ApiRequestError } from "@/lib/http/errors";

/**
 * Maximum UTF-8 byte size accepted by the catalog resource endpoint (512 KiB).
 */
export const MAX_VOCABULARY_JSON_BYTES = 512 * 1024;

const DEFAULT_LANGUAGE = "es";
const DEFAULT_SENSE_CONTEXT_TAG = "general";
const DEFAULT_SENSE_FREQUENCY = "standard";
const DEFAULT_SENSE_ICON = "lucide:book-open";
const PREVIEW_TERM_LIMIT = 5;

const utf8Encoder = new TextEncoder();

const flatVocabularySchema = z
  .object({
    title: createVocabularyResourceRequestSchema.shape.title,
    language: createVocabularyResourceRequestSchema.shape.language,
    cefr_level: createVocabularyResourceRequestSchema.shape.cefr_level,
    visual_icon: createVocabularyResourceRequestSchema.shape.visual_icon,
    items: createVocabularyBodySchema.shape.items,
    subtopics: createVocabularyBodySchema.shape.subtopics,
  })
  .strict();

/**
 * Minimal starter skeleton in the flat vocabulary JSON format.
 */
export const VOCABULARY_TEMPLATE_JSON = JSON.stringify(
  {
    title: "My Vocabulary Set",
    language: "es",
    cefr_level: "A1",
    visual_icon: "lucide:library",
    items: [
      {
        term: "el ejemplo",
        part_of_speech: "noun",
        senses: [
          {
            context_tag: "general",
            translation: "example",
            definition: "A thing characteristic of its kind or illustrating a general rule.",
            frequency: "standard",
            visual_icon: "lucide:book-open",
            seed_examples: [
              {
                target: "Este es un buen ejemplo.",
                english: "This is a good example.",
              },
            ],
          },
        ],
      },
    ],
  },
  null,
  2,
);

/**
 * Realistic example resource in the flat vocabulary JSON format ("Coffee Shop Essentials").
 */
export const VOCABULARY_EXAMPLE_JSON = JSON.stringify(
  {
    title: "Coffee Shop Essentials",
    language: "es",
    cefr_level: "A1",
    visual_icon: "lucide:coffee",
    items: [
      {
        term: "el café",
        part_of_speech: "noun",
        senses: [
          {
            context_tag: "beverage",
            translation: "coffee",
            definition: "A hot brewed drink made from roasted coffee beans.",
            frequency: "common",
            visual_icon: "lucide:coffee",
            seed_examples: [
              {
                target: "Quiero un café con leche, por favor.",
                english: "I would like a coffee with milk, please.",
              },
            ],
          },
          {
            context_tag: "place",
            translation: "café",
            definition: "A small shop or restaurant serving coffee and light refreshments.",
            frequency: "standard",
            visual_icon: "lucide:utensils",
            seed_examples: [
              {
                target: "Nos vemos en el café de la esquina.",
                english: "See you at the café on the corner.",
              },
            ],
          },
        ],
      },
      {
        term: "pedir",
        part_of_speech: "verb",
        senses: [
          {
            context_tag: "restaurant",
            translation: "to order",
            definition: "To ask for food or drinks in a café or restaurant.",
            frequency: "common",
            visual_icon: "lucide:utensils",
            seed_examples: [
              {
                target: "¿Puedo pedir la carta?",
                english: "May I order from the menu?",
              },
            ],
          },
        ],
      },
      {
        term: "la taza",
        part_of_speech: "noun",
        senses: [
          {
            context_tag: "dining",
            translation: "cup / mug",
            definition: "A small open container with a handle used for drinking hot beverages.",
            frequency: "common",
            visual_icon: "lucide:cup-soda",
            seed_examples: [
              {
                target: "Una taza grande de té verde.",
                english: "A large cup of green tea.",
              },
            ],
          },
        ],
      },
      {
        term: "la cuenta",
        part_of_speech: "noun",
        senses: [
          {
            context_tag: "payment",
            translation: "the check / bill",
            definition: "The statement of money owed for food and drinks.",
            frequency: "common",
            visual_icon: "lucide:wallet",
            seed_examples: [
              {
                target: "Disculpe, ¿nos trae la cuenta?",
                english: "Excuse me, could you bring us the check?",
              },
            ],
          },
        ],
      },
    ],
  },
  null,
  2,
);

export type VocabularyJsonInputFormat = "flat" | "wrapped";

export interface VocabularyJsonIssue {
  readonly path: string;
  readonly message: string;
}

export interface VocabularyPreviewSummary {
  readonly title: string;
  readonly language: string;
  readonly cefrLevel: CEFRLevel | null;
  readonly visualIcon: string;
  readonly termCount: number;
  readonly senseCount: number;
  readonly subtopicCount: number;
  readonly previewTerms: readonly string[];
  readonly remainingTermCount: number;
}

export type VocabularyJsonParseResult =
  | { readonly status: "empty" }
  | {
      readonly status: "invalid";
      readonly issues: readonly VocabularyJsonIssue[];
      readonly byteLength: number;
    }
  | {
      readonly status: "valid";
      readonly payload: CreateVocabularyResourcePayload;
      readonly preview: VocabularyPreviewSummary;
      readonly inputFormat: VocabularyJsonInputFormat;
      readonly byteLength: number;
    };

export interface MappedVocabularyServerErrors {
  readonly summary: string;
  readonly fieldIssues: readonly VocabularyJsonIssue[];
}

function utf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).length;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatIssuePath(segments: readonly PropertyKey[]): string {
  if (segments.length === 0) {
    return "json";
  }

  let formatted = "";
  for (const segment of segments) {
    if (typeof segment === "number") {
      formatted += `[${segment}]`;
      continue;
    }
    const key = String(segment);
    formatted = formatted.length === 0 ? key : `${formatted}.${key}`;
  }
  return formatted;
}

function formatZodIssues(issues: readonly z.core.$ZodIssue[]): VocabularyJsonIssue[] {
  const formatted: VocabularyJsonIssue[] = [];

  for (const issue of issues) {
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys) {
        formatted.push({
          path: formatIssuePath([...issue.path, key]),
          message: `Unknown field "${key}" is not allowed.`,
        });
      }
      continue;
    }

    formatted.push({
      path: formatIssuePath(issue.path),
      message: issue.message,
    });
  }

  return formatted;
}

function normalizeVocabularyPayload(
  payload: CreateVocabularyResourcePayload,
): CreateVocabularyResourcePayload {
  return {
    resource_type: "vocabulary",
    title: payload.title,
    language: payload.language || DEFAULT_LANGUAGE,
    cefr_level: payload.cefr_level ?? null,
    visual_icon: payload.visual_icon || DEFAULT_RESOURCE_ICON,
    body: {
      items: payload.body.items.map((item) => ({
        ...item,
        senses: item.senses.map((sense) => ({
          ...sense,
          context_tag: sense.context_tag ?? DEFAULT_SENSE_CONTEXT_TAG,
          frequency: sense.frequency ?? DEFAULT_SENSE_FREQUENCY,
          visual_icon: sense.visual_icon ?? DEFAULT_SENSE_ICON,
          seed_examples: sense.seed_examples ?? [],
        })),
      })),
      ...(payload.body.subtopics !== undefined ? { subtopics: payload.body.subtopics } : {}),
    },
  };
}

function collectCrossFieldIssues(
  payload: CreateVocabularyResourcePayload,
  inputFormat: VocabularyJsonInputFormat,
): VocabularyJsonIssue[] {
  const issues: VocabularyJsonIssue[] = [];
  const prefix = inputFormat === "wrapped" ? "body." : "";
  const seenLexemeIds = new Set<string>();
  const seenSenseIds = new Set<string>();

  for (const [itemIndex, item] of payload.body.items.entries()) {
    if (item.lexeme_id) {
      if (seenLexemeIds.has(item.lexeme_id)) {
        issues.push({
          path: `${prefix}items[${itemIndex}].lexeme_id`,
          message: `Duplicate lexeme_id "${item.lexeme_id}" must be unique across items.`,
        });
      } else {
        seenLexemeIds.add(item.lexeme_id);
      }
    }

    for (const [senseIndex, sense] of item.senses.entries()) {
      if (sense.sense_id) {
        if (seenSenseIds.has(sense.sense_id)) {
          issues.push({
            path: `${prefix}items[${itemIndex}].senses[${senseIndex}].sense_id`,
            message: `Duplicate sense_id "${sense.sense_id}" must be unique across items[].senses.`,
          });
        } else {
          seenSenseIds.add(sense.sense_id);
        }
      }
    }
  }

  const seenSubtopicIds = new Set<string>();
  for (const [subtopicIndex, subtopic] of (payload.body.subtopics ?? []).entries()) {
    if (subtopic.subtopic_id) {
      if (seenSubtopicIds.has(subtopic.subtopic_id)) {
        issues.push({
          path: `${prefix}subtopics[${subtopicIndex}].subtopic_id`,
          message: `Duplicate subtopic_id "${subtopic.subtopic_id}" must be unique across subtopics.`,
        });
      } else {
        seenSubtopicIds.add(subtopic.subtopic_id);
      }
    }

    const seenInSubtopic = new Set<string>();
    for (const [senseRefIndex, senseId] of subtopic.sense_ids.entries()) {
      if (!seenSenseIds.has(senseId)) {
        issues.push({
          path: `${prefix}subtopics[${subtopicIndex}].sense_ids[${senseRefIndex}]`,
          message: `Unknown sense_id "${senseId}". Subtopics require explicit sense_ids defined on items[].senses.`,
        });
        continue;
      }
      if (seenInSubtopic.has(senseId)) {
        issues.push({
          path: `${prefix}subtopics[${subtopicIndex}].sense_ids[${senseRefIndex}]`,
          message: `Duplicate sense_id "${senseId}" within the same subtopic.`,
        });
        continue;
      }
      seenInSubtopic.add(senseId);
    }
  }

  return issues;
}

function buildVocabularyPreviewSummary(
  payload: CreateVocabularyResourcePayload,
): VocabularyPreviewSummary {
  const items = payload.body.items;
  const senseCount = items.reduce((total, item) => total + item.senses.length, 0);
  const previewTerms = items.slice(0, PREVIEW_TERM_LIMIT).map((item) => item.term);

  return {
    title: payload.title,
    language: payload.language,
    cefrLevel: payload.cefr_level ?? null,
    visualIcon: payload.visual_icon,
    termCount: items.length,
    senseCount,
    subtopicCount: payload.body.subtopics?.length ?? 0,
    previewTerms,
    remainingTermCount: Math.max(0, items.length - previewTerms.length),
  };
}

/**
 * Parses, strictly validates, and normalizes flat or wrapped vocabulary JSON
 * into a ready-to-submit `CreateVocabularyResourcePayload` and preview summary.
 */
export function parseAndValidateVocabularyJson(raw: string): VocabularyJsonParseResult {
  if (raw.trim().length === 0) {
    return { status: "empty" };
  }

  const byteLength = utf8ByteLength(raw);
  if (byteLength > MAX_VOCABULARY_JSON_BYTES) {
    return {
      status: "invalid",
      issues: [{ path: "json", message: "JSON must not be larger than 512 KiB." }],
      byteLength,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof SyntaxError ? error.message : "Invalid JSON syntax.";
    return {
      status: "invalid",
      issues: [{ path: "json", message: `Invalid JSON syntax: ${detail}` }],
      byteLength,
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      status: "invalid",
      issues: [{ path: "json", message: "Vocabulary JSON root must be a JSON object." }],
      byteLength,
    };
  }

  const isWrapped = Object.hasOwn(parsed, "body") || Object.hasOwn(parsed, "resource_type");
  const inputFormat: VocabularyJsonInputFormat = isWrapped ? "wrapped" : "flat";

  let normalizedCandidate: CreateVocabularyResourcePayload;
  if (isWrapped) {
    const wrappedResult = createVocabularyResourceRequestSchema.safeParse(parsed);
    if (!wrappedResult.success) {
      return {
        status: "invalid",
        issues: formatZodIssues(wrappedResult.error.issues),
        byteLength,
      };
    }
    normalizedCandidate = normalizeVocabularyPayload(wrappedResult.data);
  } else {
    const flatResult = flatVocabularySchema.safeParse(parsed);
    if (!flatResult.success) {
      return {
        status: "invalid",
        issues: formatZodIssues(flatResult.error.issues),
        byteLength,
      };
    }
    normalizedCandidate = normalizeVocabularyPayload({
      resource_type: "vocabulary",
      title: flatResult.data.title,
      language: flatResult.data.language,
      cefr_level: flatResult.data.cefr_level,
      visual_icon: flatResult.data.visual_icon,
      body: {
        items: flatResult.data.items,
        ...(flatResult.data.subtopics !== undefined
          ? { subtopics: flatResult.data.subtopics }
          : {}),
      },
    });
  }

  const contractCheck = createVocabularyResourceRequestSchema.safeParse(normalizedCandidate);
  if (!contractCheck.success) {
    return {
      status: "invalid",
      issues: formatZodIssues(contractCheck.error.issues),
      byteLength,
    };
  }

  const payload = contractCheck.data;
  const crossFieldIssues = collectCrossFieldIssues(payload, inputFormat);
  if (crossFieldIssues.length > 0) {
    return {
      status: "invalid",
      issues: crossFieldIssues,
      byteLength,
    };
  }

  const wireByteLength = utf8ByteLength(JSON.stringify(payload));
  if (wireByteLength > MAX_VOCABULARY_JSON_BYTES) {
    return {
      status: "invalid",
      issues: [
        {
          path: "json",
          message: "Normalized JSON payload must not be larger than 512 KiB.",
        },
      ],
      byteLength,
    };
  }

  return {
    status: "valid",
    payload,
    preview: buildVocabularyPreviewSummary(payload),
    inputFormat,
    byteLength,
  };
}

/**
 * Maps an API or unknown submission error into a user-facing summary and
 * path-aligned field issues (stripping leading `"body."` for flat inputs).
 */
export function mapVocabularyServerErrors(
  error: unknown,
  inputFormat?: VocabularyJsonInputFormat,
): MappedVocabularyServerErrors {
  if (!(error instanceof ApiRequestError)) {
    return {
      summary: "We couldn't create your vocabulary resource right now. Please try again.",
      fieldIssues: [],
    };
  }

  if (error.status === 422) {
    const fieldIssues = Object.entries(error.fieldErrors).map(([path, message]) => ({
      path: inputFormat === "flat" && path.startsWith("body.") ? path.slice("body.".length) : path,
      message,
    }));

    return {
      summary: error.detail.trim() || "Please fix the highlighted validation errors.",
      fieldIssues,
    };
  }

  if (error.status === 413) {
    return {
      summary: error.detail.trim() || "JSON payload is larger than the 512 KiB limit.",
      fieldIssues: [],
    };
  }

  if (error.status === 401) {
    return {
      summary: "Your session has expired. Please sign in again and retry.",
      fieldIssues: [],
    };
  }

  return {
    summary:
      error.detail.trim() ||
      error.title.trim() ||
      "We couldn't create your vocabulary resource right now. Please try again.",
    fieldIssues: [],
  };
}

export interface PartitionedVocabularyServerError {
  readonly visualIconError: string | undefined;
  readonly alertServerError: MappedVocabularyServerErrors | null;
}

/**
 * Splits out inline `visual_icon` field errors when the cover icon field is visible
 * so `visual_icon`-only 422s do not leave an empty summary alert banner behind.
 */
export function partitionVocabularyServerError(
  serverError: MappedVocabularyServerErrors | null,
  isJsonValid: boolean,
): PartitionedVocabularyServerError {
  if (serverError === null) {
    return { visualIconError: undefined, alertServerError: null };
  }
  if (!isJsonValid) {
    return { visualIconError: undefined, alertServerError: serverError };
  }

  const visualIconError = serverError.fieldIssues.find(
    (issue) => issue.path === "visual_icon",
  )?.message;
  if (visualIconError === undefined) {
    return { visualIconError: undefined, alertServerError: serverError };
  }

  const remainingFieldIssues = serverError.fieldIssues.filter(
    (issue) => issue.path !== "visual_icon",
  );
  if (remainingFieldIssues.length === 0) {
    return { visualIconError, alertServerError: null };
  }

  return {
    visualIconError,
    alertServerError: { ...serverError, fieldIssues: remainingFieldIssues },
  };
}
