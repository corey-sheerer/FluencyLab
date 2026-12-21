import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/domains/auth/authContext";
import { ModuleForm } from "@/domains/catalog/components/ModuleForm";
import { useCreateModule } from "@/domains/catalog/useCreateModule";

export interface CreateModuleSlotProps {
  moduleContextId?: string;
}

export function CreateModuleSlot({ moduleContextId }: CreateModuleSlotProps) {
  const { status } = useAuth();
  const createModule = useCreateModule();
  const navigate = useNavigate();

  if (status === "initializing") {
    return (
      <Card
        role="status"
        aria-label="Loading module form"
        aria-busy="true"
        className="w-full max-w-xl bg-card"
      >
        <CardHeader>
          <Skeleton className="h-6 w-40" />
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-11 w-full" />
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-24 w-full" />
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-28" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-11 w-14 rounded-full" />
              <Skeleton className="h-11 w-11 rounded-full" />
              <Skeleton className="h-11 w-11 rounded-full" />
              <Skeleton className="h-11 w-11 rounded-full" />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-12" />
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Skeleton className="h-11 w-24" />
            <Skeleton className="h-12 w-36" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (status === "unauthenticated") {
    const redirectTarget = moduleContextId
      ? `/create?tab=modules&module=${encodeURIComponent(moduleContextId)}`
      : "/create?tab=modules";

    return (
      <Card className="w-full max-w-xl bg-card">
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
              <AppIcon icon="lucide:lock" size={20} />
            </span>
            <CardTitle>
              <h3 className="font-display text-lg leading-snug font-medium text-foreground">
                Create a personal module
              </h3>
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Personal modules are saved privately to your My Library so you can organize study
            resources across devices. Sign in to create a module.
          </p>
          <div>
            <Button asChild className="min-h-11 min-w-11 w-full px-5 sm:w-fit">
              <Link to="/login" search={{ redirect: redirectTarget }}>
                Sign in
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <ModuleForm
      isSubmitting={createModule.isPending}
      submitError={createModule.error}
      onSubmit={async (values) => {
        try {
          const created = await createModule.mutateAsync(values);
          toast.success("Created in My Library");
          await navigate({
            to: "/modules/$moduleId",
            params: { moduleId: created.id },
          });
        } catch {
          // Request errors are exposed on createModule.error and rendered by ModuleForm.
        }
      }}
      onCancel={() => {
        void navigate({
          to: "/create",
          search: moduleContextId
            ? { tab: "resources", module: moduleContextId }
            : { tab: "resources" },
          replace: true,
        });
      }}
    />
  );
}
