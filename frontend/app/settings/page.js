"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Lock, Save, User } from "lucide-react";
import { homeFor, requireAuth } from "../../lib/auth";
import { changePassword, errorText, getMe, updateName } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Logo } from "../../components/ui/logo";
import { Notice } from "../../components/ui/notice";

export default function SettingsPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [home, setHome] = useState("/dashboard");

  useEffect(() => {
    async function init() {
      const user = await requireAuth(router);
      if (!user) return;
      try {
        const me = await getMe();
        if (me.role !== "admin" && me.membership_status !== "approved") {
          router.push("/standby");
          return;
        }
        setName(me.full_name || "");
        setHome(homeFor(me));
      } catch (err) {
        setError(errorText(err, "Could not load settings"));
      }
    }
    init();
  }, [router]);

  async function saveName(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      const saved = await updateName(name);
      setName(saved.full_name);
      setMessage("Name saved.");
    } catch (err) {
      setError(errorText(err, "Could not save the name"));
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setMessage("Password changed.");
    } catch (err) {
      setError(errorText(err, "Could not change the password"));
    }
  }

  return (
    <main className="h-screen overflow-y-auto bg-ink px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-[560px]">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => router.push(home)} className="-ml-3">
            <ArrowLeft aria-hidden />
            Back
          </Button>
          <Logo className="h-6" />
        </div>
        <h1 className="mb-5 mt-6 text-2xl font-bold tracking-tight">Settings</h1>

        {(message || error) && (
          <div className="mb-4 grid gap-2">
            {message && <Notice tone="accent">{message}</Notice>}
            {error && <Notice>{error}</Notice>}
          </div>
        )}

        <form onSubmit={saveName} className="rounded-3xl bg-surface p-5 sm:p-6">
          <h2 className="mb-4 flex items-center gap-2.5 text-base font-semibold"><User className="size-[18px] text-accent" aria-hidden /> Profile</h2>
          <Field label="Name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" className="mt-4"><Save aria-hidden /> Save name</Button>
        </form>

        <form onSubmit={savePassword} className="mt-4 rounded-3xl bg-surface p-5 sm:p-6">
          <h2 className="mb-4 flex items-center gap-2.5 text-base font-semibold"><Lock className="size-[18px] text-accent" aria-hidden /> Change password</h2>
          <div className="grid gap-4">
            <Field label="Current password" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            <Field label="New password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
          <Button type="submit" className="mt-4"><KeyRound aria-hidden /> Change password</Button>
        </form>
      </div>
    </main>
  );
}
