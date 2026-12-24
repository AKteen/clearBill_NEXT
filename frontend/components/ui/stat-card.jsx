import { cn } from "@/lib/utils";

export function StatCard({ label, value, icon: Icon, tone = "neutral" }) {
  return (
    <div className="rounded-2xl bg-ink p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted">{label}</span>
        <span className={cn(
          "grid size-7 place-items-center rounded-lg",
          tone === "accent" && "bg-accent/15 text-accent",
          tone === "alert" && "bg-alert/15 text-alert-text",
          tone === "neutral" && "bg-raised text-muted"
        )}>
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p className="mt-1 text-[22px] font-bold leading-tight tracking-tight tabular-nums">{value}</p>
    </div>
  );
}
