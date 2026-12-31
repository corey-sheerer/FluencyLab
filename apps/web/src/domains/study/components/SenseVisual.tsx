import { useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import type { StudyVisualAsset } from "@/domains/study/studySense";
import { env } from "@/config/env";
import { resolveMediaUrl } from "@/lib/media/resolveMediaUrl";
import { cn } from "@/lib/utils";

export interface SenseVisualProps {
  asset: StudyVisualAsset | null;
  icon: string;
  mediaBaseUrl?: string;
  className?: string;
}

export function SenseVisual({
  asset,
  icon,
  mediaBaseUrl = env.VITE_MEDIA_BASE_URL,
  className,
}: SenseVisualProps) {
  const url = asset ? resolveMediaUrl(asset.path, mediaBaseUrl) : null;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!url || failedUrl === url) {
    return <IconBadge icon={icon} />;
  }

  return (
    <span className={cn("flex shrink-0 rounded-2xl border border-border bg-[oklch(0.97_0.01_85)] p-1.5", className)}>
      <img
        src={url}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="async"
        className="size-24 object-contain sm:size-36"
        onError={() => {
          setFailedUrl(url);
        }}
      />
    </span>
  );
}

function IconBadge({ icon }: { icon: string }) {
  const resolved = resolvePermissiveIcon(icon);
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-primary sm:size-20">
      <AppIcon icon={resolved} size={28} className="sm:hidden" />
      <AppIcon icon={resolved} size={40} className="hidden sm:inline-flex" />
    </span>
  );
}
