import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const controlClass =
  "w-full rounded-xl bg-ink text-content caret-accent transition-colors hover:bg-raised/60 focus:bg-raised focus-visible:outline-none";

/** Labelled input with an optional leading icon and trailing control. */
export function Field({ label, icon: Icon, trailing, hideLabel = false, className, inputClassName, ...props }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1.5 block text-[13px] font-medium text-muted"}>{label}</label>
      <div className="relative">
        {Icon && <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted" aria-hidden />}
        <input id={id} className={cn(controlClass, "h-11 px-3.5 text-sm", Icon && "pl-11", trailing && "pr-12", inputClassName)} {...props} />
        {trailing && <div className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</div>}
      </div>
    </div>
  );
}

export function Select({ label, className, children, ...props }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className="relative">
        <select id={id} className={cn(controlClass, "h-10 cursor-pointer appearance-none pl-3 pr-9 text-[13px]")} {...props}>{children}</select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      </div>
    </div>
  );
}

export function Checkbox({ label, ...props }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 text-[13px] text-content">
      <input type="checkbox" className="size-4 cursor-pointer accent-accent" {...props} />
      {label}
    </label>
  );
}
