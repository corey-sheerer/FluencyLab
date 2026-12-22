import { describe, expect, it } from "vitest";

import {
  canAddResources,
  mergeResourceRefs,
  moveResourceRef,
  reinsertResourceRef,
  removeResourceRef,
} from "@/domains/catalog/moduleResources";
import { MAX_MODULE_RESOURCES, type ResourceRef } from "@/domains/catalog/schemas";

const RES_A: ResourceRef = {
  id: "VOCAB-0000000000000001",
  resource_type: "vocabulary",
  title: "Greetings",
};

const RES_B: ResourceRef = {
  id: "SONG-0000000000000002",
  resource_type: "song",
  title: "Cancion del Sol",
};

const RES_C: ResourceRef = {
  id: "STORY-0000000000000003",
  resource_type: "story",
  title: "Mercado Central",
};

describe("moduleResources helpers", () => {
  it("moves resource refs up and down while returning shallow copies on boundary or invalid moves", () => {
    const original = [RES_A, RES_B, RES_C];

    const movedDown = moveResourceRef(original, 0, "down");
    expect(movedDown).toEqual([RES_B, RES_A, RES_C]);
    expect(original).toEqual([RES_A, RES_B, RES_C]);

    const movedUp = moveResourceRef(original, 2, "up");
    expect(movedUp).toEqual([RES_A, RES_C, RES_B]);

    const topNoOp = moveResourceRef(original, 0, "up");
    expect(topNoOp).toEqual(original);
    expect(topNoOp).not.toBe(original);

    const bottomNoOp = moveResourceRef(original, 2, "down");
    expect(bottomNoOp).toEqual(original);
    expect(bottomNoOp).not.toBe(original);

    expect(moveResourceRef(original, -1, "down")).toEqual(original);
    expect(moveResourceRef(original, 5, "up")).toEqual(original);
  });

  it("removes a resource ref with its original index or returns null when absent", () => {
    const original = [RES_A, RES_B, RES_C];

    const removed = removeResourceRef(original, RES_B.id);
    expect(removed).toEqual({
      next: [RES_A, RES_C],
      removed: RES_B,
      removedIndex: 1,
    });
    expect(original).toEqual([RES_A, RES_B, RES_C]);

    const missing = removeResourceRef(original, "VOCAB-9999999999999999");
    expect(missing).toEqual({
      next: [RES_A, RES_B, RES_C],
      removed: null,
      removedIndex: -1,
    });
    expect(missing.next).not.toBe(original);
  });

  it("reinserts a resource ref at exact, clamped, negative-clamped, or duplicate-safe positions", () => {
    expect(reinsertResourceRef([RES_A, RES_C], RES_B, 1)).toEqual([RES_A, RES_B, RES_C]);

    // List shrank after detach: clamp index to current length
    expect(reinsertResourceRef([RES_A], RES_C, 4)).toEqual([RES_A, RES_C]);

    // Negative index clamps to 0
    expect(reinsertResourceRef([RES_B, RES_C], RES_A, -3)).toEqual([RES_A, RES_B, RES_C]);

    // Duplicate ID returns shallow copy unchanged
    const current = [RES_A, RES_B];
    const dupResult = reinsertResourceRef(current, RES_B, 0);
    expect(dupResult).toEqual([RES_A, RES_B]);
    expect(dupResult).not.toBe(current);
  });

  it("merges resource refs preserving order and deduplicating existing and repeated additions", () => {
    const current = [RES_A, RES_B];
    const merged = mergeResourceRefs(current, [RES_B, RES_C, RES_C, RES_A]);

    expect(merged).toEqual([RES_A, RES_B, RES_C]);
    expect(current).toEqual([RES_A, RES_B]);
  });

  it("enforces the 50-item resource cap in canAddResources", () => {
    expect(MAX_MODULE_RESOURCES).toBe(50);
    expect(canAddResources(0, 50)).toBe(true);
    expect(canAddResources(49, 1)).toBe(true);
    expect(canAddResources(50, 0)).toBe(true);
    expect(canAddResources(50, 1)).toBe(false);
    expect(canAddResources(45, 6)).toBe(false);
    expect(canAddResources(-1, 1)).toBe(false);
    expect(canAddResources(1, -1)).toBe(false);
    expect(canAddResources(1.5, 1)).toBe(false);
    expect(canAddResources(1, 0.5)).toBe(false);
    expect(canAddResources(3, 2, 5)).toBe(true);
    expect(canAddResources(3, 3, 5)).toBe(false);
  });
});
