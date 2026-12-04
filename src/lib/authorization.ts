import type { UserRole } from "@/generated/prisma/enums";

export type AuthenticatedUser = { id: string; email: string; role: UserRole };
export class AdminRequiredError extends Error {}

export function assertAdminUser(user: AuthenticatedUser): AuthenticatedUser {
  if (user.role !== "ADMIN") throw new AdminRequiredError("Administrator access required");
  return user;
}
