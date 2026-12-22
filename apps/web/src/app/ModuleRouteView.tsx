import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { ModuleEditDialog } from "@/domains/catalog/components/ModuleEditDialog";
import { ModulePage } from "@/domains/catalog/components/ModulePage";
import { ResourcePicker } from "@/domains/catalog/components/ResourcePicker";
import type { CatalogModule, ResourceRef } from "@/domains/catalog/schemas";
import { useModuleResourceMutations } from "@/domains/catalog/useModuleResourceMutations";

export interface ModuleRouteViewProps {
  module: CatalogModule;
  isAuthenticated: boolean;
}

/**
 * Orchestrates `/modules/$moduleId` study launches and owner-gated management
 * controls (details edit, resource attachment, reordering, and detach with undo).
 */
export function ModuleRouteView({ module, isAuthenticated }: ModuleRouteViewProps) {
  const navigate = useNavigate();
  const canManage = isAuthenticated && module.visibility === "personal";
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const mutations = useModuleResourceMutations(module.id);

  const existingResourceIds = useMemo(
    () => module.resources.map((resource) => resource.id),
    [module.resources],
  );

  async function handleAttach(selected: ResourceRef[]) {
    try {
      await mutations.attach(selected);
      setIsPickerOpen(false);
    } catch {
      toast.error("Couldn't add resources. Please try again.");
    }
  }

  async function handleMove(index: number, direction: "up" | "down") {
    try {
      await mutations.reorder(index, direction);
    } catch {
      toast.error("Couldn't save resource order. Please try again.");
    }
  }

  async function handleUndoDetach(removed: ResourceRef, removedIndex: number) {
    try {
      await mutations.undoDetach(removed, removedIndex);
    } catch {
      toast.error(`Couldn't restore ${removed.title}.`);
    }
  }

  async function handleDetach(resourceId: string) {
    try {
      const { removed, removedIndex } = await mutations.detach(resourceId);
      if (removed) {
        toast(`Removed ${removed.title}`, {
          action: {
            label: "Undo",
            onClick: () => {
              void handleUndoDetach(removed, removedIndex);
            },
          },
        });
      }
    } catch {
      toast.error("Couldn't remove resource from module. Please try again.");
    }
  }

  return (
    <>
      <ModulePage
        module={module}
        isAuthenticated={isAuthenticated}
        canManage={canManage}
        isMutating={mutations.isPending}
        onBack={() => {
          if (canManage) {
            void navigate({ to: "/catalog", search: { tab: "library" } });
            return;
          }
          void navigate({ to: "/catalog" });
        }}
        onOpenLaunch={(resourceId, launchId) => {
          void navigate({
            to: "/resources/$resourceId/$toolId",
            params: { resourceId, toolId: launchId },
            search: { module: module.id },
          });
        }}
        onRequireSignIn={(resourceId, launchId) => {
          void navigate({
            to: "/login",
            search: {
              redirect: `/resources/${encodeURIComponent(resourceId)}/${encodeURIComponent(launchId)}?module=${encodeURIComponent(module.id)}`,
            },
          });
        }}
        onEditDetails={() => setIsEditOpen(true)}
        onAddResource={() => setIsPickerOpen(true)}
        onMoveResource={(index, direction) => {
          void handleMove(index, direction);
        }}
        onDetachResource={(resourceId) => {
          void handleDetach(resourceId);
        }}
      />

      {canManage ? (
        <>
          <ModuleEditDialog
            open={isEditOpen}
            onOpenChange={setIsEditOpen}
            module={module}
          />
          <ResourcePicker
            open={isPickerOpen}
            onOpenChange={setIsPickerOpen}
            existingResourceIds={existingResourceIds}
            createResourceModuleId={module.id}
            isSubmitting={mutations.isPending}
            onConfirm={(selected) => {
              void handleAttach(selected);
            }}
          />
        </>
      ) : null}
    </>
  );
}
