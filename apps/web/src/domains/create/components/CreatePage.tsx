import { useId, type ReactNode } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import type { CreateTab } from "../createSearch";
import type {
  CreateModuleContext,
  CreateResourceDetailSlotProps,
  CreateResourceOption,
} from "../types";
import { CreateHierarchyExplainer } from "./CreateHierarchyExplainer";
import { CreateModulesPanel } from "./CreateModulesPanel";
import { CreateResourcesPanel } from "./CreateResourcesPanel";

export interface CreatePageProps {
  readonly activeTab: CreateTab;
  readonly onTabChange: (tab: CreateTab) => void;
  readonly resourceOptions: readonly CreateResourceOption[];
  readonly moduleContext?: CreateModuleContext | null;
  readonly onClearModuleContext?: () => void;
  readonly resourcesSlot?: ReactNode;
  readonly resourceDetailSlot?: (props: CreateResourceDetailSlotProps) => ReactNode;
  readonly modulesSlot?: ReactNode;
  readonly creationsSlot?: ReactNode;
}

function isCreateTab(value: string): value is CreateTab {
  return value === "resources" || value === "modules";
}

export function CreatePage({
  activeTab,
  onTabChange,
  resourceOptions,
  moduleContext = null,
  onClearModuleContext,
  resourcesSlot,
  resourceDetailSlot,
  modulesSlot,
  creationsSlot,
}: CreatePageProps) {
  const creationsHeadingId = useId();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-1.5">
        <h2 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Create
        </h2>
        <p className="text-sm text-muted-foreground">
          Build standalone Learning Resources or organize them into thematic Modules.
        </p>
      </header>

      <CreateHierarchyExplainer />

      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (isCreateTab(value)) {
            onTabChange(value);
          }
        }}
        className="w-full gap-4"
      >
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger
            value="resources"
            className="min-h-11 flex-auto gap-1.5 px-2.5 text-xs sm:flex-1 sm:gap-2 sm:px-4 sm:text-sm"
          >
            <AppIcon icon="lucide:layers" size={16} className="hidden sm:inline-flex" />
            <span>Learning Resources</span>
          </TabsTrigger>
          <TabsTrigger
            value="modules"
            className="min-h-11 flex-auto gap-1.5 px-2.5 text-xs sm:flex-1 sm:gap-2 sm:px-4 sm:text-sm"
          >
            <AppIcon icon="lucide:folder" size={16} className="hidden sm:inline-flex" />
            <span>Modules</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="resources">
          {resourcesSlot !== undefined ? (
            resourcesSlot
          ) : (
            <CreateResourcesPanel
              resourceOptions={resourceOptions}
              moduleContext={moduleContext}
              onClearModuleContext={onClearModuleContext}
              resourceDetailSlot={resourceDetailSlot}
            />
          )}
        </TabsContent>

        <TabsContent value="modules">
          <CreateModulesPanel modulesSlot={modulesSlot} />
        </TabsContent>
      </Tabs>

      <section aria-labelledby={creationsHeadingId} className="flex flex-col gap-3">
        <h3 id={creationsHeadingId} className="font-display text-lg font-medium text-foreground">
          Your creations
        </h3>

        {creationsSlot !== undefined ? (
          creationsSlot
        ) : (
          <Card className="bg-card/80">
            <CardContent className="flex items-start gap-3 text-sm text-muted-foreground">
              <AppIcon icon="lucide:sparkles" size={18} className="mt-0.5 text-primary" />
              <p>
                Your personal Modules and Learning Resources will appear here once creation
                persistence is enabled.
              </p>
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
