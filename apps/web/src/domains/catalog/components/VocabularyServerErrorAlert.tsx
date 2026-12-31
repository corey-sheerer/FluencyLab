import type { MappedVocabularyServerErrors } from "@/domains/catalog/vocabularyServerErrors";

export interface VocabularyServerErrorAlertProps {
  id: string;
  serverError: MappedVocabularyServerErrors;
}

/**
 * Inline RFC 7807 ProblemDetail error banner for vocabulary submission failures.
 */
export function VocabularyServerErrorAlert({ id, serverError }: VocabularyServerErrorAlertProps) {
  return (
    <div
      id={id}
      role="alert"
      className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
    >
      <p className="font-medium break-words">{serverError.summary}</p>
      {serverError.fieldIssues.length > 0 ? (
        <ul className="flex flex-col gap-1 text-xs">
          {serverError.fieldIssues.map((issue, index) => (
            <li key={`${issue.path}-${index}`} className="flex flex-wrap items-baseline gap-x-2">
              <code className="font-mono font-semibold break-all">{issue.path}</code>
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
