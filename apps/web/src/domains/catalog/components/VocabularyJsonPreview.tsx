import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { resolvePermissiveIcon, type PermissiveIconName } from "@/components/ui/icon-allowlist";
import type { VocabularyJsonParseResult } from "@/domains/catalog/vocabularyJson";

const MAX_VISIBLE_ISSUES = 8;

export interface VocabularyJsonPreviewProps {
  readonly parseResult: VocabularyJsonParseResult;
  readonly errorId?: string;
  readonly visualIconOverride?: PermissiveIconName;
}

/**
 * Live validation and summary preview for vocabulary JSON input.
 */
export function VocabularyJsonPreview({
  parseResult,
  errorId,
  visualIconOverride,
}: VocabularyJsonPreviewProps) {
  if (parseResult.status === "empty") {
    return (
      <Card size="sm" className="border-dashed bg-muted/30 shadow-none">
        <CardContent className="flex items-start gap-3 text-sm text-muted-foreground">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
            <AppIcon icon="lucide:file-json" size={16} />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-medium text-foreground">Live preview</p>
            <p>
              Paste vocabulary JSON above, upload a <code className="font-mono">.json</code> file,
              or load the example to preview terms and validate fields before saving.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (parseResult.status === "invalid") {
    const visibleIssues = parseResult.issues.slice(0, MAX_VISIBLE_ISSUES);
    const remainingIssues = parseResult.issues.length - visibleIssues.length;

    return (
      <div
        id={errorId}
        role="alert"
        className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
      >
        <p className="font-medium">Fix the JSON issues below before creating</p>
        <ul className="flex flex-col gap-1.5">
          {visibleIssues.map((issue, index) => (
            <li key={`${issue.path}-${index}`} className="flex flex-wrap items-baseline gap-x-2">
              <code className="font-mono text-xs font-semibold break-all">{issue.path}</code>
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>
        {remainingIssues > 0 ? (
          <p className="text-xs font-medium">+{remainingIssues} more issues</p>
        ) : null}
      </div>
    );
  }

  const { preview } = parseResult;
  const previewIcon = visualIconOverride ?? resolvePermissiveIcon(preview.visualIcon);
  const termLabel = preview.termCount === 1 ? "1 term" : `${preview.termCount} terms`;
  const senseLabel = preview.senseCount === 1 ? "1 sense" : `${preview.senseCount} senses`;
  const subtopicLabel =
    preview.subtopicCount === 1 ? "1 subtopic" : `${preview.subtopicCount} subtopics`;

  return (
    <Card size="sm" aria-live="polite" className="bg-card">
      <CardContent className="flex flex-col gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <AppIcon icon={previewIcon} size={20} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <p className="font-heading text-base font-medium break-words text-foreground">
              {preview.title}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary">{preview.language.toUpperCase()}</Badge>
              {preview.cefrLevel ? <Badge>{preview.cefrLevel}</Badge> : null}
              <Badge variant="outline">{termLabel}</Badge>
              <Badge variant="outline">{senseLabel}</Badge>
              {preview.subtopicCount > 0 ? <Badge variant="outline">{subtopicLabel}</Badge> : null}
            </div>
          </div>
        </div>

        <ul className="flex flex-wrap items-center gap-1.5" aria-label="Preview terms">
          {preview.previewTerms.map((term, index) => (
            <li
              key={`${term}-${index}`}
              className="rounded-md bg-muted px-2.5 py-1 text-xs font-medium text-foreground"
            >
              {term}
            </li>
          ))}
          {preview.remainingTermCount > 0 ? (
            <li className="px-1 text-xs text-muted-foreground">
              +{preview.remainingTermCount} more
            </li>
          ) : null}
        </ul>
      </CardContent>
    </Card>
  );
}
