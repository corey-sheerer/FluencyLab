import { useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PARSING_SOURCES } from "@/domains/catalog/services";
import { cn } from "@/lib/utils";

export function ServicesPage() {
  const [sourceId, setSourceId] = useState<string | null>(null);
  const selectedSource = PARSING_SOURCES.find((source) => source.id === sourceId);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
      <section className="flex flex-col gap-2">
        <p className="text-base text-muted-foreground">
          Shared tools that more than one resource type can call.
        </p>
      </section>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-lg">Parsing service</CardTitle>
            <Badge variant="secondary">Coming soon</Badge>
          </div>
          <CardDescription>
            Accepts Spanish text, pulls out the verbs, nouns, and other vocabulary, and saves a source resource plus
            that vocabulary list.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p id="parsing-sources-label" className="text-sm font-medium text-foreground">
            Source
          </p>
          <div role="group" aria-labelledby="parsing-sources-label" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {PARSING_SOURCES.map((source) => {
              const selected = source.id === sourceId;
              return (
                <Button
                  key={source.id}
                  type="button"
                  variant="outline"
                  aria-pressed={selected}
                  className={cn(
                    "min-h-11 min-w-11 h-auto flex-col items-start gap-2 px-3 py-3 text-left whitespace-normal",
                    selected && "border-primary bg-accent",
                  )}
                  onClick={() => {
                    setSourceId(source.id);
                  }}
                >
                  <AppIcon icon={source.icon} />
                  <span className="flex flex-col items-start gap-1">
                    <span className="text-base font-medium">{source.label}</span>
                    <span className="text-sm font-normal text-muted-foreground">{source.detail}</span>
                  </span>
                </Button>
              );
            })}
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            {selectedSource
              ? `${selectedSource.label} will use the parsing service when it is available.`
              : "Choose a source. The parsing service is not available yet."}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
