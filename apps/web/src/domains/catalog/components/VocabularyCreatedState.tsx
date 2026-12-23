import { Link } from "@tanstack/react-router";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import type { VocabularyResource } from "@/domains/catalog/schemas";

export interface VocabularyCreatedStateProps {
  resource: VocabularyResource;
  attachedModule: { id: string; title: string } | null;
  attachFailure: { moduleId: string; moduleTitle: string; message: string } | null;
  isRetryingAttach: boolean;
  onRetryAttach: () => void;
  onCreateAnother: () => void;
  returnToModule: { id: string; title: string } | null;
}

/**
 * Post-create confirmation card with direct Flashcards launch, optional module attach
 * confirmation/retry recovery, and return navigation.
 */
export function VocabularyCreatedState({
  resource,
  attachedModule,
  attachFailure,
  isRetryingAttach,
  onRetryAttach,
  onCreateAnother,
  returnToModule,
}: VocabularyCreatedStateProps) {
  const termCount = resource.body.items.length;
  const senseCount = resource.body.items.reduce((total, item) => total + item.senses.length, 0);
  const termLabel = termCount === 1 ? "1 term" : `${termCount} terms`;
  const senseLabel = senseCount === 1 ? "1 sense" : `${senseCount} senses`;

  return (
    <Card className="w-full max-w-2xl bg-card">
      <CardHeader className="gap-2">
        <div role="status" className="flex items-center gap-2 text-sm font-medium text-success">
          <AppIcon icon="lucide:check-circle-2" size={18} className="shrink-0" />
          <span>Vocabulary created</span>
        </div>
        <CardTitle>
          <h2 className="font-display text-xl font-medium break-words text-foreground">
            {resource.title}
          </h2>
        </CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-border bg-muted/30 p-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <AppIcon icon={resolvePermissiveIcon(resource.visual_icon)} size={22} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary">{resource.language.toUpperCase()}</Badge>
              {resource.cefr_level ? <Badge>{resource.cefr_level}</Badge> : null}
              <Badge variant="outline">{termLabel}</Badge>
              <Badge variant="outline">{senseLabel}</Badge>
            </div>
            {attachedModule ? (
              <p
                role="status"
                className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-success"
              >
                <AppIcon icon="lucide:check" size={16} className="shrink-0" />
                <span className="min-w-0 break-words">Added to {attachedModule.title}</span>
              </p>
            ) : !attachFailure ? (
              <p className="text-sm text-muted-foreground">Saved to My Library.</p>
            ) : null}
          </div>
        </div>

        {attachFailure ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <p className="font-medium break-words">
                Saved to My Library, but couldn&apos;t add to {attachFailure.moduleTitle}.
              </p>
              <p className="break-words text-destructive/90">{attachFailure.message}</p>
            </div>
            <div>
              <Button
                type="button"
                variant="outline"
                disabled={isRetryingAttach}
                onClick={onRetryAttach}
                className="h-auto min-h-11 w-full border-destructive/40 bg-card px-4 py-2.5 text-foreground hover:bg-destructive/10 sm:w-auto"
              >
                {isRetryingAttach ? "Retrying…" : "Retry attach"}
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Button asChild className="h-auto min-h-11 w-full px-5 py-2.5 sm:w-auto">
            <Link
              to="/resources/$resourceId/$toolId"
              params={{ resourceId: resource.id, toolId: "flashcards" }}
              search={attachedModule ? { module: attachedModule.id } : { from: "library" }}
            >
              <AppIcon icon="lucide:layers" size={16} className="shrink-0" />
              Start Flashcards
            </Link>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={onCreateAnother}
            className="h-auto min-h-11 w-full px-4 py-2.5 sm:w-auto"
          >
            Create another
          </Button>

          <Button
            asChild
            variant="ghost"
            className="h-auto min-h-11 w-full min-w-0 max-w-full shrink justify-start px-3 py-2.5 sm:ml-auto sm:w-auto sm:justify-center"
          >
            {returnToModule ? (
              <Link to="/create/modules/$moduleId" params={{ moduleId: returnToModule.id }}>
                <AppIcon icon="lucide:arrow-left" size={16} className="shrink-0" />
                <span className="min-w-0 truncate">Back to {returnToModule.title}</span>
              </Link>
            ) : (
              <Link to="/create">
                <AppIcon icon="lucide:arrow-left" size={16} className="shrink-0" />
                <span className="min-w-0 truncate">Back to Create</span>
              </Link>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
