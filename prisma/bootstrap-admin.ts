import { bootstrapAdministrator } from "./admin-bootstrap";
import { getPrisma } from "../src/lib/prisma";
import { getServerEnv } from "../src/lib/env";

const prisma = getPrisma();
async function main() {
  const email = getServerEnv().ADMIN_EMAIL;
  if (!email) throw new Error("Set ADMIN_EMAIL to an existing signed-in account");
  const result = await bootstrapAdministrator(prisma, email);
  if (!result.promoted) throw new Error("Account does not exist yet. Sign in first.");
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
