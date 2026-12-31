import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { setupServer } from "msw/node";
import { createElement } from "react";
import { afterAll, afterEach, beforeAll, vi } from "vitest";

// @iconify/react schedules async loader setTimeout callbacks that its unmount
// effect does not cancel (stale closure over abort state), which can fire after
// Vitest tears down jsdom and throw `ReferenceError: window is not defined`.
vi.mock("@iconify/react", () => ({
  Icon: ({
    width,
    height,
  }: {
    width?: number | string;
    height?: number | string;
  }) => createElement("svg", { "aria-hidden": "true", width, height }),
}));

export const server = setupServer();

beforeAll(() => {
  Object.defineProperty(window, "scrollTo", { value: vi.fn(), writable: true, configurable: true });
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});
