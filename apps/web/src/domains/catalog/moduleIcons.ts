import type { PermissiveIconName } from "@/components/ui/icon-allowlist";

export interface ModuleIconOption {
  readonly icon: PermissiveIconName;
  readonly label: string;
}

export const DEFAULT_MODULE_ICON: PermissiveIconName = "lucide:book-open";

export const DEFAULT_VISIBLE_ICON_COUNT = 20;

export const CURATED_MODULE_ICONS: readonly ModuleIconOption[] = [
  { icon: "lucide:book-open", label: "Open book" },
  { icon: "lucide:utensils", label: "Utensils" },
  { icon: "lucide:coffee", label: "Coffee cup" },
  { icon: "lucide:plane", label: "Airplane" },
  { icon: "lucide:map", label: "Map" },
  { icon: "lucide:home", label: "Home" },
  { icon: "lucide:shopping-bag", label: "Shopping bag" },
  { icon: "lucide:music", label: "Music notes" },
  { icon: "lucide:film", label: "Film strip" },
  { icon: "lucide:message-circle", label: "Speech bubble" },
  { icon: "lucide:briefcase", label: "Briefcase" },
  { icon: "lucide:heart", label: "Heart" },
  { icon: "lucide:globe", label: "Globe" },
  { icon: "lucide:calendar", label: "Calendar" },
  { icon: "lucide:graduation-cap", label: "Graduation cap" },
  { icon: "lucide:cooking-pot", label: "Cooking pot" },
  { icon: "lucide:sun", label: "Sun" },
  { icon: "lucide:train-front", label: "Train" },
  { icon: "lucide:camera", label: "Camera" },
  { icon: "lucide:sparkles", label: "Sparkles" },
  { icon: "lucide:trees", label: "Trees" },
  { icon: "lucide:dumbbell", label: "Dumbbell" },
  { icon: "lucide:palette", label: "Artist palette" },
  { icon: "lucide:heart-pulse", label: "Health pulse" },
  { icon: "lucide:building-2", label: "City buildings" },
  { icon: "lucide:waves", label: "Ocean waves" },
  { icon: "lucide:mountain", label: "Mountain" },
  { icon: "lucide:book-marked", label: "Bookmarked book" },
  { icon: "lucide:pen-line", label: "Writing pen" },
  { icon: "lucide:headphones", label: "Headphones" },
  { icon: "lucide:theater", label: "Theater masks" },
  { icon: "lucide:wine", label: "Wine glass" },
  { icon: "lucide:store", label: "Market storefront" },
  { icon: "lucide:shirt", label: "Shirt" },
  { icon: "lucide:paw-print", label: "Paw print" },
  { icon: "lucide:wallet", label: "Wallet" },
  { icon: "lucide:newspaper", label: "Newspaper" },
  { icon: "lucide:laptop", label: "Laptop" },
  { icon: "lucide:clock", label: "Clock" },
  { icon: "lucide:compass", label: "Compass" },
  { icon: "lucide:bike", label: "Bicycle" },
  { icon: "lucide:flower-2", label: "Flower" },
  { icon: "lucide:gift", label: "Gift box" },
  { icon: "lucide:flame", label: "Flame" },
];
