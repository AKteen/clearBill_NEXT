import { cn } from "@/lib/utils";
import { statusInfo } from "@/lib/status";

const TONES = {
  accent: "bg-accent/15 text-accent",
  alert: "bg-alert/15 text-alert-text",
  neutral: "bg-raised text-muted",
};

export function Badge({ tone = "neutral", className, children }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", TONES[tone], className)}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }) {
  const { label, icon: Icon, tone, spin } = statusInfo(status);
  return (
    <Badge tone={tone}>
      <Icon className={cn("size-3.5", spin && "animate-spin")} aria-hidden />
      {label}
    </Badge>
  );
}
