import { MAX_MODULE_RESOURCES, type ResourceRef } from "@/domains/catalog/schemas";

export interface RemoveResourceRefResult {
  next: ResourceRef[];
  removed: ResourceRef | null;
  removedIndex: number;
}

/**
 * Comparator that orders timestamped catalog items from newest to oldest.
 */
export function compareUpdatedAtDesc(
  a: { updated_at: string },
  b: { updated_at: string },
): number {
  const aTime = Date.parse(a.updated_at);
  const bTime = Date.parse(b.updated_at);
  if (!Number.isNaN(aTime) && !Number.isNaN(bTime)) {
    return bTime - aTime;
  }
  return b.updated_at.localeCompare(a.updated_at);
}

/**
 * Swaps a resource reference one position up or down, returning a shallow copy
 * unchanged when the move would cross array bounds.
 */
export function moveResourceRef(
  refs: readonly ResourceRef[],
  index: number,
  direction: "up" | "down",
): ResourceRef[] {
  if (!Number.isInteger(index) || index < 0 || index >= refs.length) {
    return [...refs];
  }

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  const current = refs[index];
  const target = refs[targetIndex];
  if (!current || !target) {
    return [...refs];
  }

  const next = [...refs];
  next[index] = target;
  next[targetIndex] = current;
  return next;
}

/**
 * Removes the matching resource reference and returns its original index for undo.
 */
export function removeResourceRef(
  refs: readonly ResourceRef[],
  resourceId: string,
): RemoveResourceRefResult {
  const removedIndex = refs.findIndex((ref) => ref.id === resourceId);
  if (removedIndex === -1) {
    return {
      next: [...refs],
      removed: null,
      removedIndex: -1,
    };
  }

  const removed = refs[removedIndex] ?? null;
  return {
    next: [...refs.slice(0, removedIndex), ...refs.slice(removedIndex + 1)],
    removed,
    removedIndex,
  };
}

/**
 * Reinserts a previously removed resource reference at its original index
 * (clamped to the current array bounds) unless its ID is already present.
 */
export function reinsertResourceRef(
  current: readonly ResourceRef[],
  ref: ResourceRef,
  originalIndex: number,
): ResourceRef[] {
  if (current.some((item) => item.id === ref.id)) {
    return [...current];
  }

  const safeIndex = Number.isFinite(originalIndex) ? Math.trunc(originalIndex) : current.length;
  const clampedIndex = Math.min(Math.max(0, safeIndex), current.length);

  return [...current.slice(0, clampedIndex), ref, ...current.slice(clampedIndex)];
}

/**
 * Appends additions whose IDs are not already in the current resource list,
 * preserving order and preventing duplicates.
 */
export function mergeResourceRefs(
  current: readonly ResourceRef[],
  additions: readonly ResourceRef[],
): ResourceRef[] {
  const seen = new Set(current.map((ref) => ref.id));
  const next = [...current];

  for (const addition of additions) {
    if (!seen.has(addition.id)) {
      seen.add(addition.id);
      next.push(addition);
    }
  }

  return next;
}

/**
 * Checks whether adding `addCount` resources stays within the per-module cap.
 */
export function canAddResources(
  currentCount: number,
  addCount: number,
  max = MAX_MODULE_RESOURCES,
): boolean {
  if (!Number.isInteger(currentCount) || !Number.isInteger(addCount) || !Number.isInteger(max)) {
    return false;
  }
  return currentCount >= 0 && addCount >= 0 && max >= 0 && currentCount + addCount <= max;
}
