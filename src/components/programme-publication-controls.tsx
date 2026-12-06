"use client";
export function ProgrammePublicationControls({ confirmed, disabled, working, onConfirm, onPublish, onCancel, confirmation, publishLabel, trainee, version, activate }: {
  confirmed: boolean; disabled: boolean; working: boolean; onConfirm: (value: boolean) => void;
  onPublish: () => void; onCancel: () => void; confirmation: string; publishLabel: string;
  trainee: string; version: number; activate: boolean;
}) {
  return <div className="sticky top-[4.75rem] z-20 space-y-2 rounded-2xl border border-primary/25 bg-card/95 p-3 shadow-sm backdrop-blur sm:p-4" aria-label="Publication approval">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs"><p className="break-all font-semibold">{trainee} · version {version}</p><p className="font-medium text-primary">{activate ? "Assign for future workouts" : "Publish without changing assignment"}</p></div>
    <div className="flex flex-col justify-between gap-2 lg:flex-row lg:items-center"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={disabled || working} onChange={e => onConfirm(e.target.checked)} />{confirmation}</label><div className="flex shrink-0 gap-2"><button type="button" className="min-h-11 rounded-xl border px-3 text-sm font-semibold disabled:opacity-50" disabled={working} onClick={onCancel}>Cancel preview</button><button type="button" className="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50" disabled={disabled || working || !confirmed} onClick={onPublish}>{working ? "Publishing…" : publishLabel}</button></div></div>
  </div>;
}
