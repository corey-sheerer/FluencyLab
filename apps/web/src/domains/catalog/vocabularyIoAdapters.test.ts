import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createBrowserClipboardAdapter,
  createBrowserJsonFileReaderAdapter,
  validateJsonUploadFile,
} from "@/domains/catalog/vocabularyIoAdapters";
import { MAX_VOCABULARY_JSON_BYTES } from "@/domains/catalog/vocabularyJson";

describe("vocabularyIoAdapters", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("validateJsonUploadFile", () => {
    it("accepts .json files and application/json MIME types within size limits", () => {
      expect(
        validateJsonUploadFile({ name: "vocab.json", size: 256, type: "" }),
      ).toBeNull();
      expect(
        validateJsonUploadFile({ name: "VOCAB.JSON", size: 1024, type: "text/plain" }),
      ).toBeNull();
      expect(
        validateJsonUploadFile({
          name: "export",
          size: MAX_VOCABULARY_JSON_BYTES,
          type: "application/json; charset=utf-8",
        }),
      ).toBeNull();
    });

    it("rejects non-JSON files, 0-byte empty files, and files exceeding 512 KiB", () => {
      expect(
        validateJsonUploadFile({ name: "notes.txt", size: 120, type: "text/plain" }),
      ).toBe("Please choose a .json file.");
      expect(
        validateJsonUploadFile({ name: "cards.csv", size: 120, type: "text/csv" }),
      ).toBe("Please choose a .json file.");
      expect(
        validateJsonUploadFile({ name: "empty.json", size: 0, type: "application/json" }),
      ).toBe("Selected JSON file is empty.");
      expect(
        validateJsonUploadFile({
          name: "huge.json",
          size: MAX_VOCABULARY_JSON_BYTES + 1,
          type: "application/json",
        }),
      ).toBe("JSON file must not be larger than 512 KiB.");
    });
  });

  describe("createBrowserClipboardAdapter", () => {
    it("writes text using navigator.clipboard when available", async () => {
      const writeTextSpy = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("navigator", {
        clipboard: { writeText: writeTextSpy },
      });

      const adapter = createBrowserClipboardAdapter();
      await adapter.writeText('{"title":"Coffee"}');

      expect(writeTextSpy).toHaveBeenCalledWith('{"title":"Coffee"}');
    });

    it("throws a normalized error when clipboard API is unavailable or rejected", async () => {
      vi.stubGlobal("navigator", {});
      const adapter = createBrowserClipboardAdapter();

      await expect(adapter.writeText("abc")).rejects.toThrow(
        "Clipboard access is unavailable in this browser.",
      );

      vi.stubGlobal("navigator", {
        clipboard: {
          writeText: vi.fn().mockRejectedValue(new DOMException("NotAllowedError")),
        },
      });

      await expect(adapter.writeText("abc")).rejects.toThrow(
        "Could not copy to clipboard. Check browser permissions and try again.",
      );
    });
  });

  describe("createBrowserJsonFileReaderAdapter", () => {
    it("reads text from a valid JSON file", async () => {
      const reader = createBrowserJsonFileReaderAdapter();
      const content = await reader.readText({
        name: "coffee.json",
        size: 32,
        type: "application/json",
        text: () => Promise.resolve('{"title":"Coffee"}'),
      });

      expect(content).toBe('{"title":"Coffee"}');
    });

    it("rejects before reading invalid files and normalizes read or blank-content errors", async () => {
      const reader = createBrowserJsonFileReaderAdapter();
      const textSpy = vi.fn().mockResolvedValue("should not be read");

      await expect(
        reader.readText({
          name: "notes.txt",
          size: 32,
          type: "text/plain",
          text: textSpy,
        }),
      ).rejects.toThrow("Please choose a .json file.");
      expect(textSpy).not.toHaveBeenCalled();

      await expect(
        reader.readText({
          name: "broken.json",
          size: 32,
          type: "application/json",
          text: () => Promise.reject(new DOMException("NotReadableError")),
        }),
      ).rejects.toThrow("Could not read the selected JSON file.");

      await expect(
        reader.readText({
          name: "whitespace.json",
          size: 4,
          type: "application/json",
          text: () => Promise.resolve("   \n"),
        }),
      ).rejects.toThrow("Selected JSON file is empty.");
    });
  });
});
