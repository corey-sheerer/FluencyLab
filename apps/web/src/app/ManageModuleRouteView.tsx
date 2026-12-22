import { useMemo, useState } from "react";
import { toast } from "sonner";

import { ManageModulePage } from "@/domains/catalog/components/ManageModulePage";
import { ModuleEditDialog } from "@/domains/catalog/components/ModuleEditDialog";
import { ResourcePicker } from "@/domains/catalog/components/ResourcePicker";
import type { CatalogModule, ResourceRef } from "@/domains/catalog/schemas";
import { useModuleResourceMutations } from "@/domains/catalog/useModuleResourceMutations";

export interface ManageModuleRouteViewProps {
  module: CatalogModule;
}

/**
 * Orchestrates `/create/modules/$moduleId` metadata edits, resource attachment,
 * reordering, and detach with non-stale undo.
 */
export function ManageModuleRouteView({ module }: ManageModuleRouteViewProps) {
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const mutations = useModuleResourceMutations(module.id);

  const existingResourceIds = useMemo(
    () => module.resources.map((resource) => resource.id),
    [module.resources],
  );

  async function handleAttach(selected: ResourceRef[]) {
    try {
      const updated = await mutations.attach(selected);
      if (updated) {
        setIsPickerOpen(false);
      }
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
      <ManageModulePage
        module={module}
        isMutating={mutations.isPending}
        onEditDetails={() => setIsEditOpen(true)}
        onAddResource={() => setIsPickerOpen(true)}
        onMoveResource={(index, direction) => {
          void handleMove(index, direction);
        }}
        onDetachResource={(resourceId) => {
          void handleDetach(resourceId);
        }}
      />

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
  );
}
