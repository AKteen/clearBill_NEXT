"use client";

// Adapted from the Wensity sidebar on 21st.dev:
// https://21st.dev/@wensity/components/sidebar

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const isSmallScreen = () => window.matchMedia("(max-width: 767px)").matches;

/** Open by default on large screens. On small screens it is a drawer over the page. */
export function useSidebar() {
  // null until the screen size is known; CSS picks the right default for the first paint.
  const [open, setOpen] = useState(null);
  useEffect(() => { setOpen(!isSmallScreen()); }, []);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const close = useCallback(() => setOpen(false), []);
  const closeOnSmall = useCallback(() => { if (isSmallScreen()) setOpen(false); }, []);
  return { open, toggle, close, closeOnSmall };
}

export function Sidebar({ open, onClose, label, children }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event) => { if (event.key === "Escape" && isSmallScreen()) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      {open && <button type="button" className="fixed inset-0 z-30 cursor-default bg-black/60 md:hidden" onClick={onClose} aria-label="Close sidebar" />}
      <aside
        aria-label={label}
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-[272px] shrink-0 overflow-hidden bg-surface duration-200 ease-out md:static md:z-auto",
          "transition-[width,transform,visibility]",
          open && "visible translate-x-0",
          open === null && "invisible -translate-x-full md:visible md:translate-x-0",
          open === false && "invisible -translate-x-full md:w-0 md:translate-x-0"
        )}
      >
        <div className="flex h-full w-[272px] flex-col">{children}</div>
      </aside>
    </>
  );
}

export function SidebarToggle({ open, onClick }) {
  return (
    <Button variant="ghost" size="icon" onClick={onClick} aria-label={open ? "Hide sidebar" : "Show sidebar"} aria-expanded={open}>
      <PanelLeft aria-hidden />
    </Button>
  );
}

export function SidebarSection({ label, className, contentClassName, children }) {
  return (
    <section aria-label={label} className={cn("px-3 pt-4", className)}>
      <h2 className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</h2>
      <div className={contentClassName}>{children}</div>
    </section>
  );
}

/** A link when `href` is given, otherwise a button. */
export function SidebarItem({ icon: Icon, iconClassName, active = false, group, detail, href, children, ...props }) {
  const still = useReducedMotion();
  const Tag = href ? Link : "button";
  return (
    <Tag
      {...(href ? { href } : { type: "button" })}
      aria-current={active ? (href ? "page" : "true") : undefined}
      className={cn(
        "relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-colors",
        active ? "text-content" : "text-muted hover:bg-raised/60 hover:text-content"
      )}
      {...props}
    >
      {active && (
        <motion.span
          aria-hidden
          layoutId={`${group}-active`}
          transition={still ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 42 }}
          className="absolute inset-0 rounded-xl bg-raised"
        />
      )}
      <Icon className={cn("relative size-[18px] shrink-0", active && "text-accent", iconClassName)} aria-hidden />
      <span className="relative min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {detail && <span className="block truncate text-[11px] font-normal text-muted">{detail}</span>}
      </span>
    </Tag>
  );
}

export function SidebarFooter({ name, children }) {
  return (
    <div className="flex items-center gap-2.5 px-4 py-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent/15 text-[13px] font-bold text-accent" aria-hidden>
        {(name || "U")[0].toUpperCase()}
      </span>
      <p className="min-w-0 flex-1 truncate text-[13px] font-medium">{name}</p>
      {children}
    </div>
  );
}
