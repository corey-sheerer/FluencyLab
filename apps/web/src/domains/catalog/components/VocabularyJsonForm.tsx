import { useId, useMemo, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VocabularyJsonPreview } from "@/domains/catalog/components/VocabularyJsonPreview";
import {
  VocabularyJsonToolbar,
  type VocabularyToolbarFeedback,
} from "@/domains/catalog/components/VocabularyJsonToolbar";
import { VocabularyServerErrorAlert } from "@/domains/catalog/components/VocabularyServerErrorAlert";
import {
  MAX_MODULE_RESOURCES,
  type CatalogModule,
  type CreateVocabularyResourcePayload,
} from "@/domains/catalog/schemas";
import {
  createBrowserClipboardAdapter,
  createBrowserJsonFileReaderAdapter,
  validateJsonUploadFile,
  type ClipboardAdapter,
  type JsonFileReaderAdapter,
} from "@/domains/catalog/vocabularyIoAdapters";
import {
  parseAndValidateVocabularyJson,
  VOCABULARY_EXAMPLE_JSON,
  VOCABULARY_TEMPLATE_JSON,
  type MappedVocabularyServerErrors,
  type VocabularyJsonInputFormat,
} from "@/domains/catalog/vocabularyJson";

export interface VocabularyJsonFormProps {
  personalModules: readonly CatalogModule[];
  isLoadingModules?: boolean;
  selectedModuleId: string;
  onSelectedModuleIdChange: (moduleId: string) => void;
  moduleInfoNote?: string | null;
  isSubmitting: boolean;
  serverError: MappedVocabularyServerErrors | null;
  onSubmit: (
    payload: CreateVocabularyResourcePayload,
    inputFormat: VocabularyJsonInputFormat,
  ) => void;
  onDraftChange?: () => void;
  clipboardAdapter?: ClipboardAdapter;
  fileReaderAdapter?: JsonFileReaderAdapter;
}

/**
 * Mobile-first vocabulary JSON editor with template copy, example loader,
 * `.json` file upload, live schema preview, and optional module attachment.
 */
export function VocabularyJsonForm({
  personalModules,
  isLoadingModules = false,
  selectedModuleId,
  onSelectedModuleIdChange,
  moduleInfoNote = null,
  isSubmitting,
  serverError,
  onSubmit,
  onDraftChange,
  clipboardAdapter,
  fileReaderAdapter,
}: VocabularyJsonFormProps) {
  const baseId = useId();
  const [jsonText, setJsonText] = useState("");
  const [actionFeedback, setActionFeedback] = useState<VocabularyToolbarFeedback | null>(null);

  const activeClipboard = clipboardAdapter ?? createBrowserClipboardAdapter();
  const activeFileReader = fileReaderAdapter ?? createBrowserJsonFileReaderAdapter();
  const parseResult = useMemo(() => parseAndValidateVocabularyJson(jsonText), [jsonText]);

  const selectedModule = personalModules.find((module) => module.id === selectedModuleId);
  const isSelectedModuleFull = selectedModule
    ? selectedModule.resources.length >= MAX_MODULE_RESOURCES
    : false;
  const submitLabel =
    selectedModuleId !== "" ? "Create & add to module" : "Create vocabulary";
  const canSubmit = parseResult.status === "valid" && !isSubmitting && !isSelectedModuleFull;

  function updateDraftText(nextValue: string, nextFeedback: VocabularyToolbarFeedback | null) {
    setJsonText(nextValue);
    setActionFeedback(nextFeedback);
    onDraftChange?.();
  }

  function handleLoadExample() {
    updateDraftText(VOCABULARY_EXAMPLE_JSON, {
      kind: "status",
      message: "Loaded example vocabulary.",
    });
  }

  async function handleCopyTemplate() {
    try {
      await activeClipboard.writeText(VOCABULARY_TEMPLATE_JSON);
      setActionFeedback({ kind: "status", message: "Template copied", isCopied: true });
    } catch (error) {
      setActionFeedback({
        kind: "error",
        message:
          error instanceof Error ? error.message : "Could not copy template to clipboard.",
      });
    }
  }

  async function handleFileSelected(file: File) {
    const validationError = validateJsonUploadFile(file);
    if (validationError !== null) {
      setActionFeedback({ kind: "error", message: validationError });
      return;
    }

    try {
      const content = await activeFileReader.readText(file);
      updateDraftText(content, { kind: "status", message: `Loaded ${file.name}` });
    } catch (error) {
      setActionFeedback({
        kind: "error",
        message:
          error instanceof Error ? error.message : "Could not read the selected JSON file.",
      });
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit(parseResult.payload, parseResult.inputFormat);
  }

  const jsonInputId = `${baseId}-json-input`;
  const moduleSelectId = `${baseId}-module-select`;
  const hintId = `${baseId}-json-hint`;
  const previewErrorId = `${baseId}-preview-error`;
  const serverErrorId = `${baseId}-server-error`;
  const moduleNoteId = `${baseId}-module-note`;

  const hasServerFieldIssues = Boolean(serverError && serverError.fieldIssues.length > 0);
  const hasJsonError = parseResult.status === "invalid" || hasServerFieldIssues;
  const jsonDescribedBy =
    [
      hintId,
      parseResult.status === "invalid" ? previewErrorId : null,
      hasServerFieldIssues ? serverErrorId : null,
    ]
      .filter((value): value is string => value !== null)
      .join(" ") || undefined;

  return (
    <Card className="w-full max-w-2xl bg-card">
      <CardContent>
        <form noValidate onSubmit={handleFormSubmit} className="flex flex-col gap-5">
          <VocabularyJsonToolbar
            disabled={isSubmitting}
            feedback={actionFeedback}
            onLoadExample={handleLoadExample}
            onCopyTemplate={() => void handleCopyTemplate()}
            onFileSelected={(file) => void handleFileSelected(file)}
          />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={jsonInputId}>Vocabulary JSON</Label>
            <Textarea
              id={jsonInputId}
              rows={12}
              value={jsonText}
              disabled={isSubmitting}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              placeholder={VOCABULARY_TEMPLATE_JSON}
              aria-invalid={hasJsonError}
              aria-describedby={jsonDescribedBy}
              onChange={(event) => updateDraftText(event.target.value, null)}
              className="min-h-64 font-mono text-base leading-relaxed"
            />
            <p id={hintId} className="text-xs text-muted-foreground">
              Supports flat or wrapped vocabulary JSON up to 512 KiB.
            </p>
          </div>

          <VocabularyJsonPreview parseResult={parseResult} errorId={previewErrorId} />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={moduleSelectId}>Add to module</Label>
            <select
              id={moduleSelectId}
              value={selectedModuleId}
              disabled={isSubmitting || isLoadingModules}
              aria-describedby={moduleInfoNote ? moduleNoteId : undefined}
              onChange={(event) => onSelectedModuleIdChange(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">Standalone (My Library only)</option>
              {personalModules.map((module) => {
                const isFull = module.resources.length >= MAX_MODULE_RESOURCES;
                return (
                  <option key={module.id} value={module.id} disabled={isFull}>
                    {isFull
                      ? `${module.title} (Full — ${MAX_MODULE_RESOURCES}/${MAX_MODULE_RESOURCES})`
                      : module.title}
                  </option>
                );
              })}
            </select>
            {moduleInfoNote ? (
              <p id={moduleNoteId} className="text-sm text-muted-foreground">
                {moduleInfoNote}
              </p>
            ) : null}
          </div>

          {serverError ? (
            <VocabularyServerErrorAlert id={serverErrorId} serverError={serverError} />
          ) : null}

          <div className="flex flex-col sm:flex-row sm:justify-end">
            <Button
              type="submit"
              disabled={!canSubmit}
              className="h-auto min-h-11 w-full px-5 py-2.5 sm:w-auto"
            >
              {isSubmitting ? "Creating…" : submitLabel}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
