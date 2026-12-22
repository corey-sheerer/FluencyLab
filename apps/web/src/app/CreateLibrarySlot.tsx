import { useAuth } from "@/domains/auth/authContext";
import { CreateLibrarySection } from "@/domains/catalog/components/CreateLibrarySection";

/**
 * Auth-gated slot that mounts personal library management on `/create` only when
 * signed in, guaranteeing zero personal API calls while signed out or initializing.
 */
export function CreateLibrarySlot() {
  const { status } = useAuth();

  if (status !== "authenticated") {
    return null;
  }

  return <CreateLibrarySection />;
}
