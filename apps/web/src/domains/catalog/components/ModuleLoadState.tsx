import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiRequestError } from "@/lib/http/errors";
import { cn } from "@/lib/utils";

interface ModuleLoadStateProps {
  query: {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => Promise<unknown>;
  };
}

export function ModuleLoadState({ query }: ModuleLoadStateProps) {
  if (query.isPending) {
    return (
      <div className="grid grid-cols-2 gap-2" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading modules</span>
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
        <p className="text-sm text-foreground">{errorMessage(query.error)}</p>
        <Button
          type="button"
          className={cn("min-h-11 min-w-11 px-4")}
          onClick={() => {
            void query.refetch();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  return null;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.detail;
  }
  return "Modules could not be loaded.";
}
