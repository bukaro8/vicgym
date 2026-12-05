import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { ExternalAiCoaching } from "@/components/external-ai-coaching";
export const dynamic = "force-dynamic";
export default async function AiCoachingPage() {
  await requireAdminUser();
  const trainees = await getPrisma().user.findMany({
    where: { role: "USER", status: "ACTIVE" },
    orderBy: { email: "asc" },
    select: { id: true, email: true },
  });
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-7 sm:px-8">
      <ExternalAiCoaching trainees={trainees} />
    </main>
  );
}
