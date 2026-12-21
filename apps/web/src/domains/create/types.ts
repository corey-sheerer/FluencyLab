import type { components } from "@/api/schema";
import type { PermissiveIconName } from "@/components/ui/icon-allowlist";

export type CreateResourceType = components["schemas"]["ResourceType"];

export interface CreateModuleContext {
  readonly id: string;
  readonly title?: string;
}

export interface CreateStudyToolPreview {
  readonly id: string;
  readonly label: string;
  readonly icon: PermissiveIconName;
  readonly ready: boolean;
}

export interface CreateResourceOption {
  readonly resourceType: CreateResourceType;
  readonly label: string;
  readonly icon: PermissiveIconName;
  readonly summary: string;
  readonly badge: string;
  readonly isPrimary?: boolean;
  readonly isAvailable: boolean;
  readonly placeholderNote: string;
  readonly studyTools: readonly CreateStudyToolPreview[];
}

export interface CreateResourceDetailSlotProps {
  readonly selectedResource: CreateResourceOption;
  readonly moduleContext: CreateModuleContext | null;
}
