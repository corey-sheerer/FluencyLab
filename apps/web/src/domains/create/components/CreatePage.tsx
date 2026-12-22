import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { AppIcon } from "@/components/ui/AppIcon";

export interface CreatePageProps {
  readonly isSignedOut?: boolean;
  readonly librarySlot?: ReactNode;
}

const HUB_CARD_CLASS =
  "flex min-h-11 flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-accent/35 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5";

export function CreatePage({ isSignedOut = false, librarySlot }: CreatePageProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
      <h2 className="font-display text-xl text-foreground sm:text-2xl">
        What would you like to create?
      </h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <Link to="/create/module" className={HUB_CARD_CLASS}>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
                <AppIcon icon="lucide:folder-plus" size={20} />
              </span>
              <AppIcon
                icon="lucide:chevron-right"
                size={18}
                className="shrink-0 text-muted-foreground"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <h3 className="font-display text-lg font-medium text-foreground">Create a Module</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Organize related resources into a thematic study path. Modules group content without
                duplicating it.
              </p>
            </div>
          </div>

          {isSignedOut ? (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <AppIcon icon="lucide:lock" size={14} className="shrink-0" />
              <span>Personal · Sign in to save</span>
            </div>
          ) : null}
        </Link>

        <Link to="/create/resources" className={HUB_CARD_CLASS}>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
                <AppIcon icon="lucide:layers" size={20} />
              </span>
              <AppIcon
                icon="lucide:chevron-right"
                size={18}
                className="shrink-0 text-muted-foreground"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <h3 className="font-display text-lg font-medium text-foreground">
                Create a Learning Resource
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Add study content like Vocabulary lists (more types may come later). Study
                standalone or attach to a Module.
              </p>
            </div>
          </div>
        </Link>
      </div>

      {librarySlot ?? null}
    </div>
  );
}
