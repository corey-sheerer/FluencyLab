import { AppShell } from "@/components/layout/AppShell";
import { LandingPage } from "@/domains/catalog/components/LandingPage";

export function App() {
  return (
    <AppShell>
      <LandingPage />
    </AppShell>
  );
}
