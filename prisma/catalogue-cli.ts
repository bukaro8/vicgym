import { getPrisma } from "../src/lib/prisma";
import { catalogueVersion, importCatalogue } from "./catalogue-import";

const prisma = getPrisma();
const [command = "install", version] = process.argv.slice(2);
async function main() {
  if (command !== "install" && command !== "import") throw new Error("Use install or import <version>");
  if (command === "import" && !version) throw new Error("Provide an explicit catalogue version");
  console.log(await importCatalogue(prisma, version ?? catalogueVersion));
  if (command === "install") console.log(await importCatalogue(prisma, "v2-capabilities-1"));
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
