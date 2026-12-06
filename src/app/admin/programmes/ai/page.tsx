import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { ExternalAiCoaching } from "@/components/external-ai-coaching";
export const dynamic = "force-dynamic";
export default async function AiCoachingPage({searchParams}:{searchParams:Promise<{traineeId?:string;mode?:string}>}) {
  await requireAdminUser();
  const trainees = await getPrisma().user.findMany({
    where: { role: "USER", status: "ACTIVE" },
    orderBy: { email: "asc" },
    select: { id: true, email: true },
  });
  const query=await searchParams;
  return (
    <main className="mx-auto w-full max-w-[100rem] px-4 py-7 sm:px-8">
      <ExternalAiCoaching key={`${query.traineeId??""}:${query.mode??"create"}`} trainees={trainees} initialTraineeId={trainees.some(t=>t.id===query.traineeId)?query.traineeId:""} initialMode={query.mode==="review"?"review":"create"} />
    </main>
  );
}
