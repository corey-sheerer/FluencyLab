import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ModuleForm } from "@/domains/catalog/components/ModuleForm";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { useUpdateModule } from "@/domains/catalog/useUpdateModule";

export interface ModuleEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  module: CatalogModule;
  onUpdated?: (updated: CatalogModule) => void;
}

interface ModuleEditDialogBodyProps {
  module: CatalogModule;
  onOpenChange: (open: boolean) => void;
  onUpdated?: (updated: CatalogModule) => void;
}

function ModuleEditDialogBody({
  module,
  onOpenChange,
  onUpdated,
}: ModuleEditDialogBodyProps) {
  const updateModule = useUpdateModule();

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Edit module</DialogTitle>
        <DialogDescription>
          Update the title, description, level, or icon for this module.
        </DialogDescription>
      </DialogHeader>
      <ModuleForm
        variant="plain"
        showHeading={false}
        showPrivacyHint={false}
        submitLabel="Save changes"
        submittingLabel="Saving…"
        isSubmitting={updateModule.isPending}
        submitError={updateModule.error}
        initialValues={{
          title: module.title,
          description: module.description,
          cefr_level: module.cefr_level,
          visual_icon: module.visual_icon,
        }}
        onCancel={() => onOpenChange(false)}
        onSubmit={async (values) => {
          try {
            const updated = await updateModule.mutateAsync({
              moduleId: module.id,
              input: {
                title: values.title,
                description: values.description,
                cefr_level: values.cefr_level ?? null,
                visual_icon: values.visual_icon,
              },
            });
            onOpenChange(false);
            toast.success("Module updated");
            onUpdated?.(updated);
          } catch {
            // Request errors are exposed on updateModule.error and rendered by ModuleForm.
          }
        }}
      />
    </DialogContent>
  );
}

/**
 * Dialog for editing a personal module's metadata. Unmounts its body when closed
 * so reopening always starts from the latest `module` prop and clears stale errors.
 */
export function ModuleEditDialog({
  open,
  onOpenChange,
  module,
  onUpdated,
}: ModuleEditDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <ModuleEditDialogBody
          module={module}
          onOpenChange={onOpenChange}
          onUpdated={onUpdated}
        />
      ) : null}
    </Dialog>
  );
}
