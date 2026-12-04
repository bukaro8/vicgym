import { getPrisma } from "../src/lib/prisma";
import { cleanupCloudinaryUploads } from "../src/server/cloudinary-cleanup";
const db = getPrisma();
async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--apply")) throw new Error("Use no argument for dry-run or --apply for explicit deletion of unreferenced uploads");
  console.log(await cleanupCloudinaryUploads(db, args.includes("--apply")));
}
main().catch(() => { console.error("Cloudinary cleanup failed. No credentials are logged."); process.exitCode = 1; })
  .finally(() => db.$disconnect());
