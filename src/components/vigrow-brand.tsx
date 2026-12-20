import Image from "next/image";

export function ViGrowBrand({ stacked = false }: { stacked?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${stacked ? "flex-col text-4xl" : "text-2xl"}`}>
      <span className={`grid shrink-0 place-items-center rounded-xl bg-[#0b1512] ${stacked ? "size-20 p-2" : "size-11 p-1"}`}>
        <Image src="/brand/vigrow-emblem.png" width={320} height={277} alt="" unoptimized className="h-auto w-full" />
      </span>
      <span className="leading-none font-black tracking-tight italic">Vi<span className="text-growth">Grow</span></span>
    </span>
  );
}
