import { getRouteApi } from "@tanstack/react-router";
import { type ReactElement, useMemo } from "react";

import { resolveLoginContext } from "@/app/routeHelpers";
import { LoginPage } from "@/domains/auth/components/LoginPage";
import { useGlobalModules } from "@/domains/catalog/useModules";

const loginRouteApi = getRouteApi("/login");

export function LoginRoute(): ReactElement {
  const { redirect } = loginRouteApi.useSearch();
  const modulesQuery = useGlobalModules();
  const { contextLabel, backLink } = useMemo(
    () => resolveLoginContext(redirect, modulesQuery.data),
    [redirect, modulesQuery.data],
  );

  return <LoginPage redirect={redirect} contextLabel={contextLabel} backLink={backLink} />;
}
