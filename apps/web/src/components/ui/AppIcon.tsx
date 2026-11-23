import { Icon } from "@iconify/react";

import { cn } from "@/lib/utils";
import { resolvePermissiveIcon, type PermissiveIconName } from "@/components/ui/icon-allowlist";

interface AppIconProps {
  icon: PermissiveIconName;
  className?: string;
  size?: number;
}

export function AppIcon({ icon, className, size = 20 }: AppIconProps) {
  const resolved = resolvePermissiveIcon(icon);

  return (
    <span data-icon={resolved} className={cn("inline-flex shrink-0", className)}>
      <Icon icon={resolved} width={size} height={size} aria-hidden="true" />
    </span>
  );
}
