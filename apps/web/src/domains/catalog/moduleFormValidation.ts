import type { CEFRLevel } from "@/domains/catalog/schemas";
import { ApiRequestError } from "@/lib/http/errors";

export const TITLE_MAX = 80;
export const DESCRIPTION_MAX = 280;
export const DESCRIPTION_COUNTER_THRESHOLD = 220;
export const UNKNOWN_SUBMIT_ERROR = "We couldn't save your module right now. Please try again.";
export const CEFR_OPTIONS: readonly (CEFRLevel | null)[] = [null, "A1", "A2", "B1", "B2", "C1", "C2"];

export type ModuleFormField = "title" | "description" | "cefr_level" | "visual_icon";

export interface ClientFieldErrors {
  readonly title?: string;
  readonly description?: string;
}

export interface ServerErrorState {
  readonly fieldErrors: Partial<Record<ModuleFormField, string>>;
  readonly formError: string | null;
  readonly unmappedMessages: readonly string[];
}

const MAPPED_FIELDS: ReadonlySet<string> = new Set([
  "title",
  "description",
  "cefr_level",
  "visual_icon",
]);

/**
 * Counts Unicode code points so multi-byte characters (e.g. emoji) count as 1.
 */
export function codePointCount(text: string): number {
  return Array.from(text).length;
}

function isMappedField(field: string): field is ModuleFormField {
  return MAPPED_FIELDS.has(field);
}

/**
 * Validates module title and description against trimmed code-point bounds.
 */
export function validateModuleFormValues(title: string, description: string): ClientFieldErrors {
  const errors: { title?: string; description?: string } = {};
  const titleLen = codePointCount(title.trim());
  const descLen = codePointCount(description.trim());

  if (titleLen === 0) {
    errors.title = "Title is required.";
  } else if (titleLen > TITLE_MAX) {
    errors.title = `Title must be ${TITLE_MAX} characters or fewer.`;
  }

  if (descLen === 0) {
    errors.description = "Description is required.";
  } else if (descLen > DESCRIPTION_MAX) {
    errors.description = `Description must be ${DESCRIPTION_MAX} characters or fewer.`;
  }

  return errors;
}

/**
 * Maps an API or unknown submission error into per-field and banner error state,
 * suppressing fields that the user has edited since the error was returned.
 */
export function mapServerErrors(
  submitError: unknown,
  dismissedFields: readonly ModuleFormField[],
): ServerErrorState {
  if (!submitError) {
    return { fieldErrors: {}, formError: null, unmappedMessages: [] };
  }
  if (!(submitError instanceof ApiRequestError)) {
    return { fieldErrors: {}, formError: UNKNOWN_SUBMIT_ERROR, unmappedMessages: [] };
  }

  const fieldErrors: Partial<Record<ModuleFormField, string>> = {};
  const unmappedMessages: string[] = [];

  for (const [field, message] of Object.entries(submitError.fieldErrors)) {
    if (isMappedField(field)) {
      if (!dismissedFields.includes(field)) {
        fieldErrors[field] = message;
      }
    } else if (message.trim().length > 0) {
      unmappedMessages.push(message);
    }
  }

  const hasFieldErrors = Object.keys(submitError.fieldErrors).length > 0;
  const showBanner = !hasFieldErrors || unmappedMessages.length > 0;
  const detail = submitError.detail.trim() || submitError.title.trim() || UNKNOWN_SUBMIT_ERROR;

  return {
    fieldErrors,
    formError: showBanner ? detail : null,
    unmappedMessages,
  };
}
