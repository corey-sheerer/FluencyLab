import { z } from "zod";

import type { components } from "@/api/schema";

export const UserStatusSchema = z.enum(["active", "disabled", "deleted"]) satisfies z.ZodType<
  components["schemas"]["UserStatus"]
>;

export const UserSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  email_verified: z.boolean(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  auth_providers: z.array(z.string()),
  status: UserStatusSchema,
  created_at: z.string(),
  updated_at: z.string(),
  last_seen_at: z.string(),
}) satisfies z.ZodType<components["schemas"]["User"]>;

export type User = z.infer<typeof UserSchema>;
export type UserStatus = z.infer<typeof UserStatusSchema>;
