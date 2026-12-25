"use client";
import { useState } from "react";
import Image from "next/image";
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

  const fieldBg = "bg-surface hover:bg-raised focus:bg-raised";

  return (
    <main className="flex h-screen overflow-hidden bg-[#090A0C] font-brand">
      <div className="relative hidden h-full aspect-[819/1024] max-w-[50vw] shrink-0 overflow-hidden bg-black lg:block">
        <Image
          src="/login-hero.png"
          alt="ClearBill"
          fill
          priority
          sizes="50vw"
          className="object-cover object-center"
        />
        <div className="pointer-events-none absolute left-7 top-7 z-20">
          <Logo className="text-[22px]" iconClassName="size-8" />
        </div>
        <div className="pointer-events-none absolute bottom-7 left-7 right-7 z-20">
          <p className="inline-block bg-gradient-to-r from-white via-zinc-200 to-zinc-400 bg-clip-text text-[28px] font-bold leading-tight tracking-tight text-transparent">
            Clarity starts here.
          </p>
          <p className="mt-1.5 text-[14.5px] font-medium tracking-wide text-zinc-300/85">
            Bring every invoice into focus.
          </p>
        </div>
      </div>

      <div className="flex h-full min-w-0 flex-1 overflow-y-auto p-6 sm:p-10">
        <div className="m-auto w-full max-w-[380px]">
          <Logo className="mb-8 flex justify-center text-[28px] lg:hidden" iconClassName="size-10" />
          <h1 className="text-center text-[30px] font-bold leading-tight tracking-tight">{isSignup ? "Create account" : "Welcome back"}</h1>
          <p className="mt-1.5 text-center text-[15px] text-muted">
            {isSignup ? "Start auditing invoices with AI" : "Sign in to your workspace"}
          </p>

          <form onSubmit={handleSubmit} className="mt-8 grid gap-4">
            {isSignup && (
              <Field label="Full name" icon={User} placeholder="Your full name" autoComplete="name" required inputClassName={fieldBg} value={fullName} onChange={(e) => setFullName(e.target.value)} />
            )}
            <Field label="Email address" icon={Mail} type="email" placeholder="you@company.com" autoComplete="email" required inputClassName={fieldBg} value={email} onChange={(e) => setEmail(e.target.value)} />
            <Field
              label="Password"
              icon={Lock}
              type={showPassword ? "text" : "password"}
              placeholder={isSignup ? "Create a password" : "Enter your password"}
              autoComplete={isSignup ? "new-password" : "current-password"}
              required
              inputClassName={fieldBg}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              trailing={
                <Button variant="ghost" size="icon" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
                  {showPassword ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </Button>
              }
            />
            {isSignup && (
              <Field label="Organization join code" icon={KeyRound} placeholder="e.g. CLEAR01" autoComplete="off" required inputClassName={fieldBg} value={joinCode} onChange={(e) => setJoinCode(e.target.value)} />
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
      </div>
    </main>
  );
}
