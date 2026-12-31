import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/domains/auth/authContext";
import { VocabularyCreatedState } from "@/domains/catalog/components/VocabularyCreatedState";
import { VocabularyJsonForm } from "@/domains/catalog/components/VocabularyJsonForm";
import { mergeResourceRefs } from "@/domains/catalog/moduleResources";
import {
  MAX_MODULE_RESOURCES,
  type CatalogModule,
  type CreateVocabularyResourcePayload,
  type VocabularyResource,
} from "@/domains/catalog/schemas";
import { useCreateVocabularyResource } from "@/domains/catalog/useCreateVocabularyResource";
import { usePersonalModules } from "@/domains/catalog/useModules";
import { useUpdateModule } from "@/domains/catalog/useUpdateModule";
import type { VocabularyJsonInputFormat } from "@/domains/catalog/vocabularyJson";
import {
  mapVocabularyServerErrors,
  type MappedVocabularyServerErrors,
} from "@/domains/catalog/vocabularyServerErrors";
import { ApiRequestError, getApiErrorMessage } from "@/lib/http/errors";

export interface CreateVocabularySlotProps {
  moduleId?: string;
}

interface CreatedVocabularyResult {
  resource: VocabularyResource;
  attachedModule: { id: string; title: string } | null;
  attachFailure: { moduleId: string; moduleTitle: string; message: string } | null;
}

function formatAttachError(error: unknown): string {
  const fallback =
    error instanceof ApiRequestError
      ? error.title.trim() || "Please try again."
      : "Could not attach this resource to the module. Please try again.";
  return getApiErrorMessage(error, fallback);
}

function resolveModuleInfoNote(
  moduleId: string | undefined,
  modulesResolved: boolean,
  modulesError: boolean,
  matchedModule: CatalogModule | undefined,
  hasManualOverride: boolean,
): string | null {
  if (!moduleId || hasManualOverride) return null;
  if (modulesError) return "Couldn't load your modules right now — saving as a standalone resource.";
  if (!modulesResolved) return null;
  if (!matchedModule) return "That module isn't editable in your library — saving as a standalone resource instead.";
  if (matchedModule.resources.length >= MAX_MODULE_RESOURCES) {
    return `That module already reached the ${MAX_MODULE_RESOURCES}-resource limit — saving as a standalone resource instead.`;
  }
  return null;
}

/**
 * Auth-gated cross-domain container composing vocabulary JSON authoring,
 * optional personal-module attachment, and partial-failure retry recovery.
 */
export function CreateVocabularySlot({ moduleId }: CreateVocabularySlotProps) {
  const { status } = useAuth();
  const isSignedIn = status === "authenticated";
  const personalModulesQuery = usePersonalModules({ enabled: isSignedIn });
  const createVocabulary = useCreateVocabularyResource();
  const updateModule = useUpdateModule();

  const [manualSelectedModuleId, setManualSelectedModuleId] = useState<string | null>(null);
  const [serverError, setServerError] = useState<MappedVocabularyServerErrors | null>(null);
  const [createdResult, setCreatedResult] = useState<CreatedVocabularyResult | null>(null);

  const personalModules = personalModulesQuery.data ?? [];
  const matchedUrlModule =
    isSignedIn && moduleId
      ? personalModules.find((mod) => mod.id === moduleId && mod.visibility === "personal")
      : undefined;
  const returnToModule = matchedUrlModule
    ? { id: matchedUrlModule.id, title: matchedUrlModule.title }
    : null;

  const isMatchedModuleFull = matchedUrlModule
    ? matchedUrlModule.resources.length >= MAX_MODULE_RESOURCES
    : false;
  const autoSelectedModuleId = matchedUrlModule && !isMatchedModuleFull ? matchedUrlModule.id : "";
  const effectiveSelectedModuleId = manualSelectedModuleId ?? autoSelectedModuleId;

  async function attachResourceToModule(resource: VocabularyResource, targetId: string, targetTitle: string) {
    const targetModule = personalModules.find((mod) => mod.id === targetId);
    if (!targetModule) {
      setCreatedResult({
        resource,
        attachedModule: null,
        attachFailure: {
          moduleId: targetId,
          moduleTitle: targetTitle,
          message: "That module is no longer available in your library.",
        },
      });
      return;
    }
    const nextResourceIds = mergeResourceRefs(targetModule.resources, [
      { id: resource.id, resource_type: resource.resource_type, title: resource.title },
    ]).map((ref) => ref.id);
    try {
      const updated = await updateModule.mutateAsync({ moduleId: targetId, input: { resource_ids: nextResourceIds } });
      setCreatedResult({ resource, attachedModule: { id: updated.id, title: updated.title }, attachFailure: null });
    } catch (error) {
      setCreatedResult({
        resource,
        attachedModule: null,
        attachFailure: { moduleId: targetId, moduleTitle: targetTitle, message: formatAttachError(error) },
      });
    }
  }

  async function handleSubmit(payload: CreateVocabularyResourcePayload, inputFormat: VocabularyJsonInputFormat) {
    setServerError(null);
    let created: VocabularyResource;
    try {
      created = await createVocabulary.mutateAsync(payload);
    } catch (error) {
      setServerError(mapVocabularyServerErrors(error, inputFormat));
      return;
    }

    const targetModule = effectiveSelectedModuleId
      ? personalModules.find((mod) => mod.id === effectiveSelectedModuleId)
      : undefined;
    if (!targetModule) {
      setCreatedResult({ resource: created, attachedModule: null, attachFailure: null });
      return;
    }
    await attachResourceToModule(created, targetModule.id, targetModule.title);
  }

  const loginRedirect = moduleId
    ? `/create/resources/vocabulary?module=${encodeURIComponent(moduleId)}`
    : "/create/resources/vocabulary";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-5">
      <Button asChild variant="ghost" className="min-h-11 min-w-11 w-fit max-w-full gap-2 px-2">
        {returnToModule ? (
          <Link to="/create/modules/$moduleId" params={{ moduleId: returnToModule.id }}>
            <AppIcon icon="lucide:arrow-left" size={18} className="shrink-0" />
            <span className="min-w-0 truncate">Back to {returnToModule.title}</span>
          </Link>
        ) : (
          <Link to="/create/resources">
            <AppIcon icon="lucide:arrow-left" size={18} className="shrink-0" />
            Back to resources
          </Link>
        )}
      </Button>

      {status === "initializing" ? (
        <Card role="status" aria-label="Loading vocabulary form" aria-busy="true" className="w-full max-w-2xl bg-card">
          <CardHeader><Skeleton className="h-6 w-48" /></CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-11 w-32" />
              <Skeleton className="h-11 w-32" />
              <Skeleton className="h-11 w-28" />
            </div>
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-11 w-full" />
            <div className="flex justify-end"><Skeleton className="h-11 w-40" /></div>
          </CardContent>
        </Card>
      ) : !isSignedIn ? (
        <Card className="w-full max-w-2xl bg-card">
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
                <AppIcon icon="lucide:lock" size={20} />
              </span>
              <CardTitle>
                <h2 className="font-display text-lg leading-snug font-medium text-foreground">
                  Create a vocabulary resource
                </h2>
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Personal vocabulary resources are saved privately to your My Library so you can study
              and attach them to modules across devices. Sign in to continue.
            </p>
            <div>
              <Button asChild className="min-h-11 min-w-11 w-full px-5 sm:w-fit">
                <Link to="/login" search={{ redirect: loginRedirect }}>Sign in</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : createdResult ? (
        <VocabularyCreatedState
          resource={createdResult.resource}
          attachedModule={createdResult.attachedModule}
          attachFailure={createdResult.attachFailure}
          isRetryingAttach={updateModule.isPending}
          onRetryAttach={() => {
            if (createdResult.attachFailure) {
              void attachResourceToModule(
                createdResult.resource,
                createdResult.attachFailure.moduleId,
                createdResult.attachFailure.moduleTitle,
              );
            }
          }}
          onCreateAnother={() => {
            setCreatedResult(null);
            setServerError(null);
            setManualSelectedModuleId(null);
          }}
          returnToModule={returnToModule}
        />
      ) : (
        <VocabularyJsonForm
          personalModules={personalModules}
          isLoadingModules={personalModulesQuery.isPending && !personalModulesQuery.data}
          selectedModuleId={effectiveSelectedModuleId}
          onSelectedModuleIdChange={setManualSelectedModuleId}
          moduleInfoNote={resolveModuleInfoNote(
            moduleId,
            personalModulesQuery.isSuccess,
            personalModulesQuery.isError && !personalModulesQuery.data,
            matchedUrlModule,
            manualSelectedModuleId !== null,
          )}
          isSubmitting={createVocabulary.isPending || updateModule.isPending}
          serverError={serverError}
          onSubmit={(payload, inputFormat) => void handleSubmit(payload, inputFormat)}
          onDraftChange={() => {
            if (serverError) setServerError(null);
          }}
        />
      )}
    </div>
  );
}
