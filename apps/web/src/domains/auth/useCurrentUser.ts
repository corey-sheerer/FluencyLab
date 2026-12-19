import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/domains/auth/authContext";
import { UserSchema, type User } from "@/domains/auth/schemas";
import { request } from "@/lib/http/request";

export function currentUserQueryKey(uid: string | undefined) {
  return ["users", "me", uid] as const;
}

export function useCurrentUser() {
  const { status, user } = useAuth();
  const uid = user?.uid;

  return useQuery({
    queryKey: currentUserQueryKey(uid),
    enabled: status === "authenticated" && Boolean(uid),
    retry: false,
    queryFn: ({ signal }): Promise<User> =>
      request("/v1/me", {
        schema: UserSchema,
        signal,
      }),
  });
}
