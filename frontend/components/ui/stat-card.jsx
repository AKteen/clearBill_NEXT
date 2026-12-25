import { cn } from "@/lib/utils";

export function StatCard({ label, value, icon: Icon, tone = "neutral" }) {
  return (
    <div className="rounded-2xl bg-ink p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted">{label}</span>
        <Icon
          className={cn(
            "size-[18px] shrink-0",
            tone === "accent" && "text-accent",
            tone === "alert" && "text-alert-text",
            tone === "neutral" && "text-muted"
          )}
          aria-hidden
        />
      </div>
      <p className="mt-1.5 text-[22px] font-bold leading-tight tracking-tight tabular-nums">{value}</p>
    </div>
  );
}
