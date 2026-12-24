import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function Notice({ tone = "alert", className, children }) {
  const good = tone === "accent";
  const Icon = good ? CheckCircle2 : AlertTriangle;
  return (
    <div
      role={good ? "status" : "alert"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] text-content",
        good ? "bg-accent/15" : "bg-alert/15",
        className
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", good ? "text-accent" : "text-alert-text")} aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}
