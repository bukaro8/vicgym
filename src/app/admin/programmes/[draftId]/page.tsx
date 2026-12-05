import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { builderDocumentSchema } from "@/lib/programme-builder";
import { builderCatalogue } from "@/server/programme-builder";
import { ProgrammeBuilder } from "@/components/programme-builder";
export const dynamic = "force-dynamic";
export default async function BuilderPage({
  params,
}: {
  params: Promise<{ draftId: string }>;
}) {
  const actor = await requireAdminUser(),
    { draftId } = await params;
  if (!z.string().uuid().safeParse(draftId).success) notFound();
  const db = getPrisma();
  const draft = await db.programmeDraft.findFirst({
    where: { id: draftId, authorId: actor.id },
  });
  if (!draft) notFound();
  const document = builderDocumentSchema.parse(draft.document);
  const [data, trainees] = await Promise.all([
    builderCatalogue(db, document),
    db.user.findMany({
      where: { role: "USER", status: "ACTIVE" },
      orderBy: { email: "asc" },
      select: { id: true, email: true },
    }),
  ]);
  return (
    <main className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-8">
      <ProgrammeBuilder
        initial={{
          id: draft.id,
          revision: draft.revision,
          document,
          traineeId: draft.traineeId,
          programId: draft.programId,
          published: !!draft.publishedAt,
          archived: !!draft.archivedAt,
        }}
        catalogue={data.catalogue}
        profiles={data.profiles}
        trainees={trainees}
      />
    </main>
  );
}
