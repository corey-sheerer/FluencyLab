import { useRef, type ChangeEvent } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface VocabularyToolbarFeedback {
  readonly kind: "status" | "error";
  readonly message: string;
  readonly isCopied?: boolean;
}

export interface VocabularyJsonToolbarProps {
  disabled: boolean;
  feedback: VocabularyToolbarFeedback | null;
  onLoadExample: () => void;
  onCopyTemplate: () => void;
  onFileSelected: (file: File) => void;
}

/**
 * Mobile-first toolbar for loading an example, copying the template, or uploading a `.json` file.
 */
export function VocabularyJsonToolbar({
  disabled,
  feedback,
  onLoadExample,
  onCopyTemplate,
  onFileSelected,
}: VocabularyJsonToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isCopied = Boolean(feedback?.isCopied);

  function handleUploadClick() {
    fileInputRef.current?.click();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    onFileSelected(file);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={onLoadExample}
          className="h-auto min-h-11 gap-2 px-3.5 py-2"
        >
          <AppIcon icon="lucide:sparkles" size={16} />
          Load example
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={onCopyTemplate}
          className="h-auto min-h-11 gap-2 px-3.5 py-2"
        >
          <AppIcon icon={isCopied ? "lucide:check" : "lucide:copy"} size={16} />
          Copy template
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={handleUploadClick}
          className="h-auto min-h-11 gap-2 px-3.5 py-2"
        >
          <AppIcon icon="lucide:upload" size={16} />
          Upload .json
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          disabled={disabled}
          aria-label="Upload vocabulary JSON file"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>

      {feedback ? (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn(
            "text-sm",
            feedback.kind === "error" ? "text-destructive" : "text-success",
          )}
        >
          {feedback.message}
        </p>
      ) : null}
    </div>
  );
}
