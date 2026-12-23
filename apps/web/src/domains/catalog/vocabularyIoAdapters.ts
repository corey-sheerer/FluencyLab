import { MAX_VOCABULARY_JSON_BYTES } from "@/domains/catalog/vocabularyJson";

export interface ClipboardAdapter {
  readonly writeText: (text: string) => Promise<void>;
}

export interface JsonFileLike {
  readonly name: string;
  readonly size: number;
  readonly type: string;
  readonly text: () => Promise<string>;
}

export interface JsonFileReaderAdapter {
  readonly readText: (file: JsonFileLike) => Promise<string>;
}

const utf8Encoder = new TextEncoder();

/**
 * Validates file extension/MIME type and byte size before reading a JSON file into memory.
 * Returns `null` when valid or a user-facing error message when rejected.
 */
export function validateJsonUploadFile(
  file: Pick<JsonFileLike, "name" | "size" | "type">,
): string | null {
  const normalizedName = file.name.trim().toLowerCase();
  const normalizedType = file.type.trim().toLowerCase().split(";")[0]?.trim() ?? "";

  const isJsonExtension = normalizedName.endsWith(".json");
  const isJsonMime = normalizedType === "application/json";
  if (!isJsonExtension && !isJsonMime) {
    return "Please choose a .json file.";
  }

  if (file.size <= 0) {
    return "Selected JSON file is empty.";
  }

  if (file.size > MAX_VOCABULARY_JSON_BYTES) {
    return "JSON file must not be larger than 512 KiB.";
  }

  return null;
}

/**
 * Browser clipboard adapter isolating `navigator.clipboard.writeText` with normalized errors.
 */
export function createBrowserClipboardAdapter(): ClipboardAdapter {
  return {
    async writeText(text: string): Promise<void> {
      const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
      if (!clipboard || typeof clipboard.writeText !== "function") {
        throw new Error("Clipboard access is unavailable in this browser.");
      }

      try {
        await clipboard.writeText(text);
      } catch {
        throw new Error("Could not copy to clipboard. Check browser permissions and try again.");
      }
    },
  };
}

/**
 * Browser file reader adapter isolating `file.text()` with pre-read validation and normalized errors.
 */
export function createBrowserJsonFileReaderAdapter(): JsonFileReaderAdapter {
  return {
    async readText(file: JsonFileLike): Promise<string> {
      const validationError = validateJsonUploadFile(file);
      if (validationError !== null) {
        throw new Error(validationError);
      }

      let content: string;
      try {
        content = await file.text();
      } catch {
        throw new Error("Could not read the selected JSON file.");
      }

      if (content.trim().length === 0) {
        throw new Error("Selected JSON file is empty.");
      }

      if (utf8Encoder.encode(content).length > MAX_VOCABULARY_JSON_BYTES) {
        throw new Error("JSON file must not be larger than 512 KiB.");
      }

      return content;
    },
  };
}
