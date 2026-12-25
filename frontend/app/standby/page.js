"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Hourglass, KeyRound, LogOut, XCircle } from "lucide-react";
import { homeFor, requireAuth, signOut } from "../../lib/auth";
import { errorText, getJoinStatus, getMe, requestJoin } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Logo } from "../../components/ui/logo";
import { Notice } from "../../components/ui/notice";

export default function StandbyPage() {
  const router = useRouter();
  const [status, setStatus] = useState("pending");
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function init() {
      const user = await requireAuth(router);
      if (!user) return;
      try {
        const me = await getMe();
        if (me.role === "admin" || me.membership_status === "approved") {
          router.push(homeFor(me));
          return;
        }
        const join = await getJoinStatus();
        setStatus(join.request_status || me.membership_status || "pending");
      } catch (err) {
        setError(errorText(err, "Could not load your request"));
      }
    }
    init();
  }, [router]);

  async function submitAgain(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await requestJoin(joinCode);
      setStatus("pending");
      setJoinCode("");
    } catch (err) {
      setError(errorText(err, "Could not send the join request"));
    } finally {
      setSaving(false);
    }
  }

  const rejected = status === "rejected";
  const StatusIcon = rejected ? XCircle : Hourglass;
  return (
    <main className="flex h-screen overflow-y-auto bg-ink p-4 sm:p-6">
      <div className="m-auto w-full max-w-[460px] rounded-3xl bg-surface p-6 text-center sm:p-9">
        <Logo className="flex justify-center" />
        <span className={`mx-auto mt-8 grid size-14 place-items-center rounded-2xl ${rejected ? "bg-alert/15 text-alert-text" : "bg-accent/15 text-accent"}`}>
          <StatusIcon className="size-7" aria-hidden />
        </span>
        <h1 className="mt-5 text-2xl font-bold tracking-tight">{rejected ? "Request rejected" : "Waiting for approval"}</h1>
        <p className="mt-2 text-muted">
          {rejected
            ? "The admin did not approve this request. Enter another organization join code to ask again."
            : "Your account is waiting for an admin to approve entry to the organization. You can use ClearBill after that approval."}
        </p>
        {rejected && (
          <form onSubmit={submitAgain} className="mt-6 grid gap-3 text-left">
            <Field label="Organization join code" icon={KeyRound} placeholder="Enter join code" autoComplete="off" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} />
            <Button type="submit" size="lg" loading={saving} disabled={!joinCode.trim()}>
              {saving ? "Sending..." : "Request again"}
            </Button>
          </form>
        )}
        {error && <Notice className="mt-4 text-left">{error}</Notice>}
        <Button variant="ghost" className="mt-5" onClick={async () => { await signOut(); router.push("/login"); }}>
          <LogOut aria-hidden />
          Sign out
        </Button>
      </div>
    </main>
  );
}
