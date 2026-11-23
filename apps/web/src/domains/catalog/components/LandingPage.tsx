import { useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PermissiveIconName } from "@/components/ui/icon-allowlist";

interface LandingPageProps {
  greeting?: string;
}

interface CatalogModule {
  id: string;
  title: string;
  description: string;
  icon: PermissiveIconName;
  badge: string;
}

interface ObjectType {
  id: string;
  label: string;
  detail: string;
  icon: PermissiveIconName;
}

const MODULES: readonly CatalogModule[] = [
  {
    id: "cooking",
    title: "Cooking & Kitchen Essentials",
    description: "Imperatives, ingredients, and the verbs you actually use at the stove.",
    icon: "fluent-emoji-flat:shallow-pan-of-food",
    badge: "A2",
  },
  {
    id: "travel",
    title: "Travel & Transit",
    description: "Tickets, platforms, and the phrases that get you from one place to the next.",
    icon: "lucide:luggage",
    badge: "Coming Soon",
  },
];

const OBJECT_TYPES: readonly ObjectType[] = [
  {
    id: "vocabulary",
    label: "Vocabulary",
    detail: "Senses, gender, and frequency",
    icon: "lucide:book-open",
  },
  {
    id: "recipes",
    label: "Recipes",
    detail: "Steps told in the imperative",
    icon: "lucide:cooking-pot",
  },
  {
    id: "lyrics",
    label: "Song Lyrics",
    detail: "Lines, idioms, and rhythm",
    icon: "lucide:music",
  },
  {
    id: "exercises",
    label: "Exercises",
    detail: "Cloze deletions and drills",
    icon: "lucide:list-checks",
  },
];

const touchTarget = "min-h-11 min-w-11 h-auto justify-start whitespace-normal";

export function LandingPage({ greeting = "Learn a language in the scenes you actually live." }: LandingPageProps) {
  const [moduleId, setModuleId] = useState<string | null>(null);
  const [objectTypeId, setObjectTypeId] = useState<string | null>(null);
  const selectedModule = MODULES.find((module) => module.id === moduleId);
  const selectedType = OBJECT_TYPES.find((objectType) => objectType.id === objectTypeId);

  return (
    <div className="flex flex-col gap-8 px-4 py-6">
      <section className="flex max-w-xl flex-col gap-3">
        <p className="text-sm font-medium tracking-wide text-muted-foreground">Catalog</p>
        <h1 className="font-display text-4xl leading-tight text-foreground">{greeting}</h1>
        <p className="text-base text-muted-foreground">
          Modules stay portable. Vocabulary, recipes, lyrics, and exercises all share one schema.
        </p>
      </section>

      <section aria-labelledby="modules-heading" className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 id="modules-heading" className="font-display text-2xl text-foreground">
            Modules
          </h2>
        </div>
        <ul className="flex flex-col gap-3">
          {MODULES.map((module) => {
            const selected = module.id === moduleId;
            return (
              <li key={module.id}>
                <Button
                  type="button"
                  variant="outline"
                  aria-pressed={selected}
                  className={`${touchTarget} w-full items-start gap-3 px-4 py-4 text-left ${selected ? "border-primary bg-accent dark:border-primary dark:bg-accent" : ""}`}
                  onClick={() => setModuleId(module.id)}
                >
                  <AppIcon icon={module.icon} size={28} />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-medium">{module.title}</span>
                      <Badge variant={module.badge === "A2" ? "default" : "secondary"}>{module.badge}</Badge>
                    </span>
                    <span className="text-sm font-normal text-muted-foreground">{module.description}</span>
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="object-types-heading" className="flex flex-col gap-3">
        <h2 id="object-types-heading" className="font-display text-2xl text-foreground">
          Browse by object type
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {OBJECT_TYPES.map((objectType) => {
            const selected = objectType.id === objectTypeId;
            return (
              <Button
                key={objectType.id}
                type="button"
                variant="outline"
                aria-pressed={selected}
                className={`${touchTarget} flex-col items-start gap-3 px-3 py-4 ${selected ? "border-primary bg-secondary dark:border-primary dark:bg-secondary" : ""}`}
                onClick={() => setObjectTypeId(objectType.id)}
              >
                <AppIcon icon={objectType.icon} />
                <span className="flex flex-col items-start gap-1">
                  <span className="text-base font-medium">{objectType.label}</span>
                  <span className="text-sm font-normal text-muted-foreground">{objectType.detail}</span>
                </span>
              </Button>
            );
          })}
        </div>
      </section>

      <p role="status" className="text-sm text-muted-foreground">
        {selectedModule ? selectedModule.title : "No module selected"}
        {" · "}
        {selectedType ? selectedType.label : "No object type selected"}
      </p>
    </div>
  );
}
