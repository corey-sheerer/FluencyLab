import type {
  VocabularyJsonInputFormat,
  VocabularyJsonIssue,
} from "@/domains/catalog/vocabularyJson";
import { ApiRequestError } from "@/lib/http/errors";

export interface MappedVocabularyServerErrors {
  readonly summary: string;
  readonly fieldIssues: readonly VocabularyJsonIssue[];
}

export interface PartitionedVocabularyServerError {
  readonly visualIconError: string | undefined;
  readonly alertServerError: MappedVocabularyServerErrors | null;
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
