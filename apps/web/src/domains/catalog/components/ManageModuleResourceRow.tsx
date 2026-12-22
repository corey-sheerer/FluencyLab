import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { resourceTypeIcon, resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import type { ResourceRef } from "@/domains/catalog/schemas";

export interface ManageModuleResourceRowProps {
  resource: ResourceRef;
  index: number;
  totalCount: number;
  isMutating: boolean;
  onMove: (index: number, direction: "up" | "down") => void;
  onDetach: (resourceId: string) => void;
}

/**
 * Compact management row rendered directly from a `ResourceRef` with always-visible
 * reorder and detach controls so mobile reordering stays fast and dangling-ref safe.
 */
export function ManageModuleResourceRow({
  resource,
  index,
  totalCount,
  isMutating,
  onMove,
  onDetach,
}: ManageModuleResourceRowProps) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card p-3 ring-1 ring-foreground/10">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <AppIcon icon={resourceTypeIcon(resource.resource_type)} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs text-muted-foreground">
            {resourceTypeLabel(resource.resource_type)}
          </span>
          <span className="text-sm font-medium break-words text-foreground">{resource.title}</span>
        </span>
      </div>

      <div
        role="group"
        aria-label={`Manage ${resource.title}`}
        className="ml-auto flex shrink-0 items-center gap-1 rounded-lg border border-border bg-muted/30 p-0.5"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="min-h-11 min-w-11"
          disabled={index === 0 || isMutating}
          aria-label={`Move ${resource.title} up`}
          onClick={() => {
            onMove(index, "up");
          }}
        >
          <AppIcon icon="lucide:arrow-up" size={16} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="min-h-11 min-w-11"
          disabled={index === totalCount - 1 || isMutating}
          aria-label={`Move ${resource.title} down`}
          onClick={() => {
            onMove(index, "down");
          }}
        >
          <AppIcon icon="lucide:arrow-down" size={16} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="min-h-11 min-w-11 hover:bg-destructive/10 hover:text-destructive"
          disabled={isMutating}
          aria-label={`Remove ${resource.title} from module`}
          onClick={() => {
            onDetach(resource.id);
          }}
        >
          <AppIcon icon="lucide:x" size={16} />
        </Button>
      </div>
    </li>
  );
}
