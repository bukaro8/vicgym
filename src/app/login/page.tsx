import Image from "next/image";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/login-form";
import { ViGrowBrand } from "@/components/vigrow-brand";
import { getCurrentUser } from "@/server/auth";
import { authenticatedHomePath } from "@/lib/auth-routing";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const user = await getCurrentUser();
  if (user) redirect(authenticatedHomePath(user.role));
  const query = await searchParams;
  const error = typeof query.error === "string" ? query.error : null;

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.2fr_1fr]">
      <section className="relative isolate flex min-h-72 flex-col items-center justify-between gap-12 overflow-hidden bg-[#0b1512] px-5 py-7 text-white sm:min-h-96 lg:min-h-dvh lg:items-start lg:p-12">
        <Image src="/brand/training.webp" alt="" fill sizes="(min-width: 1024px) 55vw, 100vw" className="-z-20 object-cover object-[62%_center]" preload />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-[#0b1512] via-[#0b1512]/20 to-[#0b1512]/70 lg:bg-linear-to-tr" />
        <ViGrowBrand stacked />
        <p className="max-w-2xl text-center text-4xl leading-[0.95] font-black tracking-tight italic sm:text-6xl lg:text-left">Training that <span className="block text-[#22d990]">grows with you.</span></p>
      </section>
      <section className="mx-auto flex w-full max-w-lg flex-col justify-center px-4 py-7 sm:px-8 lg:py-16">
        <h1 className="mb-4 text-3xl font-bold tracking-tight sm:text-4xl">Sign in</h1>
        {error && <p role="alert" className="mb-4 rounded-2xl border border-destructive/20 bg-card p-4 text-sm text-destructive">{error === "expired-link" ? "That sign-in link has expired or was already used. Request a new one." : "That sign-in link is invalid. Request a new one."}</p>}
        <LoginForm />
      </section>
    </main>
  );
}
