"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Lock, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { changePassword, errorText, updateName } from "@/lib/api";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "profile", label: "Profile", icon: User },
  { id: "security", label: "Security", icon: Lock },
];

export function SettingsModal({ open, onClose, initialName = "", onNameSaved }) {
  const still = useReducedMotion();
  const [section, setSection] = useState("profile");
  const [name, setName] = useState(initialName);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setName(initialName || "");
      setCurrentPassword("");
      setNewPassword("");
      setMessage("");
      setError("");
    }
  }, [open, initialName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  function switchSection(id) {
    setSection(id);
    setMessage("");
    setError("");
  }

  async function saveName(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = await updateName(name);
      setName(saved.full_name);
      onNameSaved?.(saved.full_name);
      setMessage("Name saved.");
    } catch (err) {
      setError(errorText(err, "Could not save the name"));
    } finally {
      setSaving(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setMessage("Password changed.");
    } catch (err) {
      setError(errorText(err, "Could not change the password"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
          <motion.button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: still ? 0 : 0.16 }}
            className="fixed inset-0 cursor-default bg-black/70 backdrop-blur-sm"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            initial={still ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
            animate={still ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={still ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: still ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex h-[min(520px,85vh)] w-full max-w-[740px] flex-col overflow-hidden rounded-3xl bg-surface shadow-2xl sm:flex-row"
          >
            <nav aria-label="Settings sections" className="flex shrink-0 gap-1 bg-ink/60 p-3 sm:w-[200px] sm:flex-col sm:p-4">
              <p className="hidden px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-[0.08em] text-muted sm:block">Settings</p>
              {SECTIONS.map(({ id, label, icon: Icon }) => {
                const active = section === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => switchSection(id)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-colors",
                      active ? "bg-raised text-content" : "text-muted hover:bg-raised/50 hover:text-content"
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0", active && "text-accent")} aria-hidden />
                    {label}
                  </button>
                );
              })}
            </nav>

            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between px-6 pb-2 pt-5">
                <h2 className="text-lg font-bold tracking-tight">{section === "profile" ? "Profile" : "Security"}</h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close settings"
                  className="grid size-8 place-items-center rounded-full bg-raised text-muted transition-colors hover:bg-lifted hover:text-content"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-3">
                {(message || error) && (
                  <div className="mb-4 grid gap-2">
                    {message && <Notice tone="accent">{message}</Notice>}
                    {error && <Notice>{error}</Notice>}
                  </div>
                )}

                {section === "profile" ? (
                  <form onSubmit={saveName} className="rounded-2xl bg-ink/50 p-5">
                    <Field label="Name" placeholder="Your full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                    <Button type="submit" loading={saving} className="mt-4 font-normal">Save name</Button>
                  </form>
                ) : (
                  <form onSubmit={savePassword} className="rounded-2xl bg-ink/50 p-5">
                    <div className="grid gap-4">
                      <Field label="Current password" type="password" placeholder="Enter current password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
                      <Field label="New password" type="password" placeholder="Enter new password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                    </div>
                    <Button type="submit" loading={saving} className="mt-4 font-normal">Change password</Button>
                  </form>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
