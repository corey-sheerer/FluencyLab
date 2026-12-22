import { useMemo } from "react";

import { useAuth } from "@/domains/auth/authContext";
import { HomeMyLibrarySection } from "@/domains/catalog/components/HomeMyLibrarySection";
import { buildHomeLibraryItems } from "@/domains/catalog/unlinkedResources";
import { usePersonalModules } from "@/domains/catalog/useModules";
import { usePersonalResources } from "@/domains/catalog/useResources";

const HOME_LIBRARY_LIMIT = 4;

/**
 * Auth-gated slot that mounts personal library queries only when signed in,
 * guaranteeing zero personal API calls while unauthenticated or initializing.
 */
export function HomeMyLibrarySlot() {
  const { status } = useAuth();

  if (status !== "authenticated") {
    return null;
  }

  return <AuthenticatedHomeMyLibrarySlot />;
}

function AuthenticatedHomeMyLibrarySlot() {
  const modulesQuery = usePersonalModules({ enabled: true });
  const resourcesQuery = usePersonalResources({ enabled: true });

  const hasModulesData = modulesQuery.data !== undefined;
  const hasResourcesData = resourcesQuery.data !== undefined;

  const items = useMemo(() => {
    const modules = modulesQuery.data ?? [];
    const resources = resourcesQuery.data ?? [];
    return buildHomeLibraryItems(modules, resources, HOME_LIBRARY_LIMIT);
  }, [modulesQuery.data, resourcesQuery.data]);

  const isWaitingForModules =
    !hasModulesData && (modulesQuery.isPending || modulesQuery.isFetching);

  const isWaitingForMissingData =
    isWaitingForModules ||
    (!hasResourcesData && (resourcesQuery.isPending || resourcesQuery.isFetching));

  const isLoading = isWaitingForModules || (items.length === 0 && isWaitingForMissingData);

  const isError =
    items.length === 0 &&
    !isWaitingForMissingData &&
    (modulesQuery.isError || resourcesQuery.isError);

  function handleRetry() {
    if (modulesQuery.isError) {
      void modulesQuery.refetch();
    }
    if (resourcesQuery.isError) {
      void resourcesQuery.refetch();
    }
    if (!modulesQuery.isError && !resourcesQuery.isError) {
      void modulesQuery.refetch();
      void resourcesQuery.refetch();
    }
  }

  return (
    <HomeMyLibrarySection
      items={items}
      isLoading={isLoading}
      isError={isError}
      onRetry={handleRetry}
    />
  );
}
