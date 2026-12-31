import { describe, expect, it } from "vitest";

import { ApiRequestError, getApiErrorMessage } from "@/lib/http/errors";

describe("getApiErrorMessage", () => {
  const fallback = "Something went wrong.";

  it("returns the trimmed detail when error is an ApiRequestError with non-empty detail", () => {
    const error = new ApiRequestError({
      status: 500,
      title: "Internal Server Error",
      detail: "  Database connection timed out.  ",
      error_code: "internal_error",
    });

    expect(getApiErrorMessage(error, fallback)).toBe("Database connection timed out.");
  });

  it("returns fallback when ApiRequestError has empty or whitespace-only detail", () => {
    const emptyDetail = new ApiRequestError({
      status: 403,
      title: "Forbidden",
      detail: "",
      error_code: "forbidden",
    });
    const whitespaceDetail = new ApiRequestError({
      status: 503,
      title: "Unavailable",
      detail: "   \n\t  ",
      error_code: "unavailable",
    });

    expect(getApiErrorMessage(emptyDetail, fallback)).toBe(fallback);
    expect(getApiErrorMessage(whitespaceDetail, fallback)).toBe(fallback);
  });

  it("returns fallback for non-ApiRequestError values", () => {
    expect(getApiErrorMessage(new Error("Boom"), fallback)).toBe(fallback);
    expect(getApiErrorMessage("network failed", fallback)).toBe(fallback);
    expect(getApiErrorMessage(null, fallback)).toBe(fallback);
    expect(getApiErrorMessage(undefined, fallback)).toBe(fallback);
  });
});
