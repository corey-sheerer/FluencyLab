import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import type { AudioInputDevice } from "@/domains/study/audioInput";
import { isSpanishLocale, type MicBoostLevel, type SpanishLocale } from "@/domains/study/micPreferences";
import { cn } from "@/lib/utils";

const BOOSTS: readonly { id: MicBoostLevel; label: string }[] = [
  { id: "normal", label: "Normal" },
  { id: "boost", label: "Boost" },
  { id: "high", label: "High" },
];

const SPANISH_ACCENTS: readonly { id: SpanishLocale; label: string }[] = [
  { id: "es-419", label: "Latin American" },
  { id: "es-MX", label: "Mexico" },
  { id: "es-US", label: "United States" },
  { id: "es-ES", label: "Spain" },
];

export interface MicSettingsButtonProps {
  open: boolean;
  onToggle: () => void;
}

export interface MicSettingsPanelProps {
  microphones: readonly AudioInputDevice[];
  selectedDeviceId: string | null;
  activeMicLabel: string | null;
  boost: MicBoostLevel;
  spanishLocale: SpanishLocale;
  onDeviceId: (deviceId: string | null) => void;
  onBoost: (boost: MicBoostLevel) => void;
  onSpanishLocale: (locale: SpanishLocale) => void;
}

export type MicSettings = MicSettingsPanelProps;

export function MicSettingsButton({ open, onToggle }: MicSettingsButtonProps) {
  return (
    <Button type="button" variant="outline" className="min-h-11 min-w-11 px-3" aria-expanded={open} onClick={onToggle}>
      <AppIcon icon="lucide:sliders-horizontal" />
      Mic settings
    </Button>
  );
}

export function MicSettingsPanel({
  microphones,
  selectedDeviceId,
  activeMicLabel,
  boost,
  spanishLocale,
  onDeviceId,
  onBoost,
  onSpanishLocale,
}: MicSettingsPanelProps) {
  const known = selectedDeviceId !== null && microphones.some((device) => device.deviceId === selectedDeviceId);
  const active = activeMicLabel ?? microphones.find((device) => device.deviceId === selectedDeviceId)?.label ?? "System default";
  return (
    <div className="flex w-full flex-col gap-3 rounded-xl border border-border px-3 py-3">
      <p className="text-sm text-foreground">Active mic: {active}</p>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-foreground">Microphone</span>
        <select
          className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          value={selectedDeviceId ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            onDeviceId(value === "" ? null : value);
          }}
        >
          <option value="">System default</option>
          {selectedDeviceId && !known ? <option value={selectedDeviceId}>{activeMicLabel ?? "Saved microphone"}</option> : null}
          {microphones.map((device) => (
            <option key={device.deviceId} value={device.deviceId}>
              {device.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-foreground">Spanish accent</span>
        <select
          className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"
          value={spanishLocale}
          onChange={(event) => {
            if (isSpanishLocale(event.target.value)) {
              onSpanishLocale(event.target.value);
            }
          }}
        >
          {SPANISH_ACCENTS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Mic boost">
        {BOOSTS.map((item) => (
          <Button
            key={item.id}
            type="button"
            variant="outline"
            aria-pressed={boost === item.id}
            className={cn("min-h-11 min-w-11 px-4 text-base", boost === item.id && "border-primary bg-accent")}
            onClick={() => {
              onBoost(item.id);
            }}
          >
            {item.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
