import { useId, useMemo, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isPermissiveIconName, type PermissiveIconName } from "@/components/ui/icon-allowlist";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_RESOURCE_ICON } from "@/domains/catalog/catalogIcons";
import { VocabularyCoverIconField } from "@/domains/catalog/components/VocabularyCoverIconField";
import { VocabularyJsonPreview } from "@/domains/catalog/components/VocabularyJsonPreview";
import { VocabularyJsonToolbar, type VocabularyToolbarFeedback } from "@/domains/catalog/components/VocabularyJsonToolbar";
import { VocabularyModuleSelect } from "@/domains/catalog/components/VocabularyModuleSelect";
import { VocabularyServerErrorAlert } from "@/domains/catalog/components/VocabularyServerErrorAlert";
import { MAX_MODULE_RESOURCES, type CatalogModule, type CreateVocabularyResourcePayload } from "@/domains/catalog/schemas";
import {
  createBrowserClipboardAdapter,
  createBrowserJsonFileReaderAdapter,
  validateJsonUploadFile,
  type ClipboardAdapter,
  type JsonFileReaderAdapter,
} from "@/domains/catalog/vocabularyIoAdapters";
import {
  parseAndValidateVocabularyJson,
  type VocabularyJsonInputFormat,
} from "@/domains/catalog/vocabularyJson";
import {
  VOCABULARY_EXAMPLE_JSON,
  VOCABULARY_TEMPLATE_JSON,
} from "@/domains/catalog/vocabularyJsonTemplates";
import {
  partitionVocabularyServerError,
  type MappedVocabularyServerErrors,
} from "@/domains/catalog/vocabularyServerErrors";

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

interface IconOverrideState {
  readonly icon: PermissiveIconName;
  readonly baseJsonIcon: string;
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
  const [iconOverride, setIconOverride] = useState<IconOverrideState | null>(null);
  const [isIconPickerOpen, setIsIconPickerOpen] = useState(false);

  const activeClipboard = clipboardAdapter ?? createBrowserClipboardAdapter();
  const activeFileReader = fileReaderAdapter ?? createBrowserJsonFileReaderAdapter();
  const parseResult = useMemo(() => parseAndValidateVocabularyJson(jsonText), [jsonText]);

  const activeOverride: PermissiveIconName | null =
    parseResult.status === "valid" && iconOverride !== null && parseResult.payload.visual_icon === iconOverride.baseJsonIcon
      ? iconOverride.icon
      : null;

  const activeVisualIcon: PermissiveIconName =
    activeOverride ??
    (parseResult.status === "valid" && isPermissiveIconName(parseResult.payload.visual_icon)
      ? parseResult.payload.visual_icon
      : DEFAULT_RESOURCE_ICON);

  const selectedModule = personalModules.find((module) => module.id === selectedModuleId);
  const isSelectedModuleFull = selectedModule ? selectedModule.resources.length >= MAX_MODULE_RESOURCES : false;
  const submitLabel = selectedModuleId !== "" ? "Create & add to module" : "Create vocabulary";
  const canSubmit = parseResult.status === "valid" && !isSubmitting && !isSelectedModuleFull;

  function resetIconPicker() {
    setIconOverride(null);
    setIsIconPickerOpen(false);
  }

  function updateDraftText(nextValue: string, nextFeedback: VocabularyToolbarFeedback | null) {
    setJsonText(nextValue);
    setActionFeedback(nextFeedback);
    onDraftChange?.();
  }

  function handleTextareaChange(nextValue: string) {
    if (nextValue.trim().length === 0) resetIconPicker();
    updateDraftText(nextValue, null);
  }

  function handleLoadExample() {
    resetIconPicker();
    updateDraftText(VOCABULARY_EXAMPLE_JSON, { kind: "status", message: "Loaded example vocabulary." });
  }

  async function handleCopyTemplate() {
    try {
      await activeClipboard.writeText(VOCABULARY_TEMPLATE_JSON);
      setActionFeedback({ kind: "status", message: "Template copied", isCopied: true });
    } catch (error) {
      setActionFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Could not copy template to clipboard.",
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
      resetIconPicker();
      updateDraftText(content, { kind: "status", message: `Loaded ${file.name}` });
    } catch (error) {
      setActionFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Could not read the selected JSON file.",
      });
    }
  }

  function handleCoverIconChange(nextIcon: PermissiveIconName) {
    if (parseResult.status !== "valid") return;
    setIconOverride(
      nextIcon === parseResult.payload.visual_icon ? null : { icon: nextIcon, baseJsonIcon: parseResult.payload.visual_icon },
    );
    onDraftChange?.();
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (parseResult.status !== "valid" || !canSubmit) return;
    const payload: CreateVocabularyResourcePayload =
      activeOverride !== null ? { ...parseResult.payload, visual_icon: activeOverride } : parseResult.payload;
    onSubmit(payload, parseResult.inputFormat);
  }

  const jsonInputId = `${baseId}-json-input`;
  const hintId = `${baseId}-json-hint`;
  const previewErrorId = `${baseId}-preview-error`;
  const serverErrorId = `${baseId}-server-error`;

  const { visualIconError, alertServerError } = partitionVocabularyServerError(
    serverError,
    parseResult.status === "valid",
  );

  const hasServerFieldIssues = Boolean(alertServerError && alertServerError.fieldIssues.length > 0);
  const hasJsonError = parseResult.status === "invalid" || hasServerFieldIssues;
  const jsonDescribedBy = [
    hintId,
    parseResult.status === "invalid" ? previewErrorId : null,
    hasServerFieldIssues ? serverErrorId : null,
  ]
    .filter((value): value is string => value !== null)
    .join(" ");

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
              aria-describedby={jsonDescribedBy || undefined}
              onChange={(event) => handleTextareaChange(event.target.value)}
              className="min-h-64 font-mono text-base leading-relaxed"
            />
            <p id={hintId} className="text-xs text-muted-foreground">
              Supports flat or wrapped vocabulary JSON up to 512 KiB.
            </p>
          </div>

          <VocabularyJsonPreview
            parseResult={parseResult}
            errorId={previewErrorId}
            visualIconOverride={activeOverride ?? undefined}
          />

          {parseResult.status === "valid" ? (
            <VocabularyCoverIconField
              value={activeVisualIcon}
              isOpen={isIconPickerOpen}
              onToggleOpen={() => setIsIconPickerOpen((prev) => !prev)}
              onChange={handleCoverIconChange}
              disabled={isSubmitting}
              error={visualIconError}
              errorId={`${baseId}-cover-icon-error`}
            />
          ) : null}

          <VocabularyModuleSelect
            personalModules={personalModules}
            selectedModuleId={selectedModuleId}
            onSelectedModuleIdChange={onSelectedModuleIdChange}
            disabled={isSubmitting || isLoadingModules}
            infoNote={moduleInfoNote}
          />

          {alertServerError ? <VocabularyServerErrorAlert id={serverErrorId} serverError={alertServerError} /> : null}

          <div className="flex flex-col sm:flex-row sm:justify-end">
            <Button type="submit" disabled={!canSubmit} className="h-auto min-h-11 w-full px-5 py-2.5 sm:w-auto">
              {isSubmitting ? "Creating…" : submitLabel}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
