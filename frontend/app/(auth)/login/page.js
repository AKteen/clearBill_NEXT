"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail, User } from "lucide-react";
import { supabase } from "../../../lib/supabase";
import { getMe, registerAccount, errorText } from "../../../lib/api";
import { homeFor } from "../../../lib/auth";
import { Button } from "../../../components/ui/button";
import { Field } from "../../../components/ui/field";
import { Logo } from "../../../components/ui/logo";
import { Notice } from "../../../components/ui/notice";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSignup, setIsSignup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      if (isSignup) {
        await registerAccount({
          full_name: fullName,
          email,
          password,
          join_code: joinCode,
        });
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const me = await getMe();
      router.push(homeFor(me));
    } catch (err) {
      setError(errorText(err, err.message || "Could not continue"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex h-screen overflow-y-auto bg-ink p-4 sm:p-6">
      <div className="m-auto w-full max-w-[420px] rounded-3xl bg-surface p-6 sm:p-9">
        <Logo className="mx-auto h-8" />
        <h1 className="mt-8 text-center text-[28px] font-bold leading-tight tracking-tight">{isSignup ? "Create account" : "Welcome back"}</h1>
        <p className="mt-1.5 text-center text-[15px] text-muted">
          {isSignup ? "Start auditing invoices with AI" : "Sign in to your workspace"}
        </p>

        <form onSubmit={handleSubmit} className="mt-7 grid gap-4">
          {isSignup && (
            <Field label="Full name" icon={User} autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          )}
          <Field label="Email address" icon={Mail} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field
            label="Password"
            icon={Lock}
            type={showPassword ? "text" : "password"}
            autoComplete={isSignup ? "new-password" : "current-password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            trailing={
              <Button variant="ghost" size="icon" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </Button>
            }
          />
          {isSignup && (
            <Field label="Organization join code" icon={KeyRound} autoComplete="off" required value={joinCode} onChange={(e) => setJoinCode(e.target.value)} />
          )}

          {error && <Notice>{error}</Notice>}

          <Button type="submit" size="lg" loading={loading} className="mt-1 w-full">
            {loading ? "Please wait..." : isSignup ? "Sign up" : "Sign in"}
            {!loading && <ArrowRight aria-hidden />}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          {isSignup ? "Already have an account? " : "Don't have an account? "}
          <Button variant="link" size="bare" className="text-sm" onClick={() => { setIsSignup(!isSignup); setError(null); }}>
            {isSignup ? "Sign in" : "Sign up"}
          </Button>
        </p>
      </div>
    </main>
  );
}
