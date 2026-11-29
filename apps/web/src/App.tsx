import { useState } from "react";

import { AppShell, type AppView } from "@/components/layout/AppShell";
import { CatalogPage } from "@/domains/catalog/components/CatalogPage";
import { HomePage } from "@/domains/catalog/components/HomePage";
import { ServicesPage } from "@/domains/catalog/components/ServicesPage";

export function App() {
  const [view, setView] = useState<AppView>("home");
  const [openedModuleTitle, setOpenedModuleTitle] = useState<string | null>(null);
  const [catalogVisit, setCatalogVisit] = useState(0);

  function changeView(next: AppView) {
    setView(next);
    setOpenedModuleTitle(null);
    if (next === "catalog") {
      setCatalogVisit((visit) => visit + 1);
    }
  }

  return (
    <AppShell view={view} headerTitle={view === "catalog" ? openedModuleTitle : null} onViewChange={changeView}>
      {view === "home" ? <HomePage /> : null}
      {view === "catalog" ? <CatalogPage key={catalogVisit} onOpenedModule={setOpenedModuleTitle} /> : null}
      {view === "services" ? <ServicesPage /> : null}
    </AppShell>
  );
}
