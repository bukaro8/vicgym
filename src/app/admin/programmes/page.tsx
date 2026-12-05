import Link from "next/link";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { ProgrammeManager } from "@/components/programme-manager";
export const dynamic = "force-dynamic";
export default async function ProgrammesPage() {
  const actor = await requireAdminUser(),
    db = getPrisma();
  const [programmes, drafts] = await Promise.all([
    db.workoutProgram.findMany({
      where: { user: { role: "USER" } },
      orderBy: { updatedAt: "desc" },
      include: {
        user: { select: { email: true, status: true } },
        versions: {
          orderBy: { versionNumber: "desc" },
          take: 1,
          select: { id: true, versionNumber: true, nameSnapshot: true },
        },
      },
    }),
    db.programmeDraft.findMany({
      where: { authorId: actor.id, archivedAt: null, publishedAt: null },
      orderBy: { updatedAt: "desc" },
      include: { trainee: { select: { email: true } } },
    }),
  ]);
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8">
      <Link href="/admin/programmes/ai" className="mb-5 inline-flex min-h-11 items-center rounded-xl border px-4 text-sm font-semibold">External AI coaching →</Link>
      <ProgrammeManager
        programmes={programmes.map((p) => ({
          id: p.id,
          name: p.versions[0]?.nameSnapshot ?? p.name,
          status: p.status,
          email: p.user.email,
          traineeActive: p.user.status === "ACTIVE",
          activeVersionId: p.activeVersionId,
          latestVersionId: p.versions[0]?.id ?? null,
          version: p.versions[0]?.versionNumber ?? 0,
          updatedAt: p.updatedAt.toISOString(),
        }))}
        drafts={drafts.map((d) => ({
          id: d.id,
          name: (d.document as { name?: string }).name ?? "Draft",
          email: d.trainee?.email ?? "Unassigned / reusable draft",
          revision: d.revision,
          updatedAt: d.updatedAt.toISOString(),
        }))}
      />
    </main>
  );
}
