"use client";
import { useId } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

export function Tabs({ label, items, value, onChange }) {
  const id = useId();
  const still = useReducedMotion();
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl bg-surface p-1">
      {items.map(({ id: key, label: text, icon: Icon, count }) => {
        const active = key === value;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(key)}
            className={cn(
              "relative flex h-9 items-center gap-2 rounded-xl px-3.5 text-[13px] font-semibold transition-colors",
              active ? "text-ink" : "text-muted hover:text-content"
            )}
          >
            {active && (
              <motion.span
                layoutId={`${id}-tab`}
                transition={still ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 42 }}
                className="absolute inset-0 rounded-xl bg-content"
              />
            )}
            <Icon className="relative size-4" aria-hidden />
            <span className="relative">{text}</span>
            {count > 0 && (
              <span className={cn("relative rounded-full px-1.5 text-[11px] tabular-nums", active ? "bg-ink/20" : "bg-alert/20 text-alert-text")}>{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
