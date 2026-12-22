import { useId, useRef, useState, type FormEvent } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isPermissiveIconName, type PermissiveIconName } from "@/components/ui/icon-allowlist";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ModuleIconPicker } from "@/domains/catalog/components/ModuleIconPicker";
import { DEFAULT_MODULE_ICON } from "@/domains/catalog/moduleIcons";
import type { CEFRLevel, CreateModuleInput } from "@/domains/catalog/schemas";
import { ApiRequestError } from "@/lib/http/errors";
import { cn } from "@/lib/utils";

const TITLE_MAX = 80;
const DESCRIPTION_MAX = 280;
const DESCRIPTION_COUNTER_THRESHOLD = 220;
const UNKNOWN_SUBMIT_ERROR = "We couldn't save your module right now. Please try again.";
const CEFR_OPTIONS: readonly (CEFRLevel | null)[] = [null, "A1", "A2", "B1", "B2", "C1", "C2"];
const MAPPED_FIELDS: ReadonlySet<string> = new Set(["title", "description", "cefr_level", "visual_icon"]);

type ModuleFormField = "title" | "description" | "cefr_level" | "visual_icon";
interface ClientFieldErrors {
  readonly title?: string;
  readonly description?: string;
}
interface ServerErrorState {
  readonly fieldErrors: Partial<Record<ModuleFormField, string>>;
  readonly formError: string | null;
  readonly unmappedMessages: readonly string[];
}

export interface ModuleFormProps {
  onSubmit: (values: CreateModuleInput) => Promise<void> | void;
  onCancel: () => void;
  isSubmitting?: boolean;
  submitError?: unknown;
  initialValues?: Partial<
    Pick<CreateModuleInput, "title" | "description" | "cefr_level" | "visual_icon" | "language">
  >;
  heading?: string;
  readonly headingLevel?: "h2" | "h3";
  submitLabel?: string;
  submittingLabel?: string;
}

function codePointCount(text: string): number {
  return Array.from(text).length;
}

function isMappedField(field: string): field is ModuleFormField {
  return MAPPED_FIELDS.has(field);
}

function validateModuleFormValues(title: string, description: string): ClientFieldErrors {
  const errors: { title?: string; description?: string } = {};
  const titleLen = codePointCount(title.trim());
  const descLen = codePointCount(description.trim());
  if (titleLen === 0) errors.title = "Title is required.";
  else if (titleLen > TITLE_MAX) errors.title = `Title must be ${TITLE_MAX} characters or fewer.`;
  if (descLen === 0) errors.description = "Description is required.";
  else if (descLen > DESCRIPTION_MAX) {
    errors.description = `Description must be ${DESCRIPTION_MAX} characters or fewer.`;
  }
  return errors;
}

function mapServerErrors(
  submitError: unknown,
  dismissedFields: readonly ModuleFormField[],
): ServerErrorState {
  if (!submitError) return { fieldErrors: {}, formError: null, unmappedMessages: [] };
  if (!(submitError instanceof ApiRequestError)) {
    return { fieldErrors: {}, formError: UNKNOWN_SUBMIT_ERROR, unmappedMessages: [] };
  }
  const fieldErrors: Partial<Record<ModuleFormField, string>> = {};
  const unmappedMessages: string[] = [];
  for (const [field, message] of Object.entries(submitError.fieldErrors)) {
    if (isMappedField(field)) {
      if (!dismissedFields.includes(field)) fieldErrors[field] = message;
    } else if (message.trim().length > 0) {
      unmappedMessages.push(message);
    }
  }
  const hasFieldErrors = Object.keys(submitError.fieldErrors).length > 0;
  const showBanner = !hasFieldErrors || unmappedMessages.length > 0;
  const detail = submitError.detail.trim() || submitError.title.trim() || UNKNOWN_SUBMIT_ERROR;
  return { fieldErrors, formError: showBanner ? detail : null, unmappedMessages };
}

function FieldError({ id, message }: { readonly id: string; readonly message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

export function ModuleForm({
  onSubmit,
  onCancel,
  isSubmitting = false,
  submitError,
  initialValues,
  heading = "Create a module",
  headingLevel = "h3",
  submitLabel = "Create module",
  submittingLabel = "Creating…",
}: ModuleFormProps) {
  const HeadingTag = headingLevel;
  const baseId = useId();
  const [title, setTitle] = useState(initialValues?.title ?? "");
  const [description, setDescription] = useState(initialValues?.description ?? "");
  const [cefrLevel, setCefrLevel] = useState<CEFRLevel | null>(initialValues?.cefr_level ?? null);
  const [visualIcon, setVisualIcon] = useState<PermissiveIconName>(() => {
    const raw = initialValues?.visual_icon;
    return raw && isPermissiveIconName(raw) ? raw : DEFAULT_MODULE_ICON;
  });
  const [clientErrors, setClientErrors] = useState<ClientFieldErrors>({});
  const [isLocallySubmitting, setIsLocallySubmitting] = useState(false);
  const [dismissedState, setDismissedState] = useState<{
    readonly forError: unknown;
    readonly fields: readonly ModuleFormField[];
  }>({ forError: undefined, fields: [] });

  const submittingRef = useRef(false);
  const language = initialValues?.language ?? "es";
  const pending = isSubmitting || isLocallySubmitting;
  const activeDismissed = dismissedState.forError === submitError ? dismissedState.fields : [];
  const serverErrors = mapServerErrors(submitError, activeDismissed);

  const titleError = clientErrors.title ?? serverErrors.fieldErrors.title;
  const descriptionError = clientErrors.description ?? serverErrors.fieldErrors.description;
  const cefrError = serverErrors.fieldErrors.cefr_level;
  const iconError = serverErrors.fieldErrors.visual_icon;
  const descriptionCount = codePointCount(description.trim());
  const showCounter = descriptionCount > DESCRIPTION_COUNTER_THRESHOLD;
  const descriptionDescribedBy =
    [descriptionError ? `${baseId}-desc-err` : null, showCounter ? `${baseId}-desc-cnt` : null]
      .filter((id): id is string => id !== null)
      .join(" ") || undefined;

  function dismissServerField(field: ModuleFormField) {
    setDismissedState((prev) => {
      const current = prev.forError === submitError ? prev.fields : [];
      if (current.includes(field)) {
        return prev.forError === submitError ? prev : { forError: submitError, fields: current };
      }
      return { forError: submitError, fields: [...current, field] };
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submittingRef.current) return;
    const validationErrors = validateModuleFormValues(title, description);
    if (validationErrors.title || validationErrors.description) {
      setClientErrors(validationErrors);
      return;
    }
    setClientErrors({});
    setDismissedState({ forError: undefined, fields: [] });
    submittingRef.current = true;
    setIsLocallySubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        language,
        cefr_level: cefrLevel,
        visual_icon: visualIcon,
      });
    } catch {
      // Request errors are surfaced by the caller via the submitError prop.
    } finally {
      submittingRef.current = false;
      setIsLocallySubmitting(false);
    }
  }

  return (
    <Card className="w-full max-w-xl bg-card">
      <CardHeader>
        <CardTitle>
          <HeadingTag className="font-display text-lg font-medium text-foreground">{heading}</HeadingTag>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
          {serverErrors.formError ? (
            <div
              role="alert"
              className="flex flex-col gap-1 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              <p>{serverErrors.formError}</p>
              {serverErrors.unmappedMessages.length > 0 ? (
                <ul className="list-disc pl-4 text-xs">
                  {serverErrors.unmappedMessages.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${baseId}-title`}>Title</Label>
            <Input
              id={`${baseId}-title`}
              type="text"
              value={title}
              disabled={pending}
              placeholder="Oaxaca Street Food"
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? `${baseId}-title-err` : undefined}
              onChange={(event) => {
                setTitle(event.target.value);
                setClientErrors((prev) => ({ ...prev, title: undefined }));
                dismissServerField("title");
              }}
              className="min-h-11 text-base"
            />
            <FieldError id={`${baseId}-title-err`} message={titleError} />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={`${baseId}-desc`}>Description</Label>
              {showCounter ? (
                <span
                  id={`${baseId}-desc-cnt`}
                  className={cn(
                    "text-xs tabular-nums",
                    descriptionCount > DESCRIPTION_MAX ? "font-medium text-destructive" : "text-muted-foreground",
                  )}
                >
                  {descriptionCount} / {DESCRIPTION_MAX}
                </span>
              ) : null}
            </div>
            <Textarea
              id={`${baseId}-desc`}
              rows={2}
              value={description}
              disabled={pending}
              placeholder="Key phrases for ordering tacos, salsas, and drinks at street stalls."
              aria-invalid={Boolean(descriptionError)}
              aria-describedby={descriptionDescribedBy}
              onChange={(event) => {
                setDescription(event.target.value);
                setClientErrors((prev) => ({ ...prev, description: undefined }));
                dismissServerField("description");
              }}
              className="min-h-24 text-base"
            />
            <FieldError id={`${baseId}-desc-err`} message={descriptionError} />
          </div>

          <fieldset
            className="flex flex-col gap-2"
            aria-invalid={Boolean(cefrError)}
            aria-describedby={cefrError ? `${baseId}-cefr-err` : undefined}
          >
            <legend className="text-sm font-medium text-foreground">Level (optional)</legend>
            <div className="flex flex-wrap gap-2">
              {CEFR_OPTIONS.map((option) => {
                const isSelected = cefrLevel === option;
                return (
                  <button
                    key={option ?? "None"}
                    type="button"
                    disabled={pending}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setCefrLevel(option);
                      dismissServerField("cefr_level");
                    }}
                    className={cn(
                      "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
                      isSelected
                        ? "bg-primary/10 text-primary ring-2 ring-primary"
                        : "border border-border bg-card text-foreground hover:bg-muted/60",
                    )}
                  >
                    {option ?? "None"}
                  </button>
                );
              })}
            </div>
            <FieldError id={`${baseId}-cefr-err`} message={cefrError} />
          </fieldset>

          <ModuleIconPicker
            value={visualIcon}
            disabled={pending}
            error={iconError}
            errorId={`${baseId}-icon-err`}
            onChange={(nextIcon) => {
              setVisualIcon(nextIcon);
              dismissServerField("visual_icon");
            }}
          />

          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <AppIcon icon="lucide:lock" size={16} />
            <span>Saved privately to My Library · Spanish (es)</span>
          </p>

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={onCancel}
              className="h-auto min-h-11 w-full px-4 py-2.5 sm:w-auto"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending} className="h-auto min-h-12 w-full px-5 py-3 sm:w-auto">
              {pending ? submittingLabel : submitLabel}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
