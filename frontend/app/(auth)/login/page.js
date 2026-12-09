"use client";
import { useState } from "react";
import { supabase } from "../../../lib/supabase";
import { getMe } from "../../../lib/api";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Icon from "../../../components/Icon";
import IntroSplash from "../../../components/IntroSplash";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSignup, setIsSignup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [intro, setIntro] = useState(false);
  const [nextPath, setNextPath] = useState("/dashboard");

  const handleSubmit = async () => {
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      if (isSignup) {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMessage("Check your email to confirm your account.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const me = await getMe();
        setNextPath(me.role === "admin" ? "/admin" : "/dashboard");
        setIntro(true);
        return;
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.screen}>
      {intro && <IntroSplash onDone={() => router.push(nextPath)} />}
      <div style={styles.card}>
        <div style={styles.brand}>
          <Image src="/logofont.png" alt="ClearBill" width={176} height={37} priority style={{ width: 176, height: 37 }} />
        </div>

        <h1 style={styles.title}>{isSignup ? "Create account" : "Welcome back"}</h1>
        <p style={styles.subtitle}>
          {isSignup ? "Save invoices to your workspace" : "Sign in to your workspace"}
        </p>

        <div style={styles.form}>
          <label style={styles.field}>
            <Icon name="mail" size={20} color="#98a2b3" />
            <input
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={styles.input}
            />
          </label>

          <label style={styles.field}>
            <Icon name="lock" size={20} color="#98a2b3" />
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
              style={styles.input}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              style={styles.eye}
            >
              <Icon name={showPassword ? "visibility_off" : "visibility"} size={20} color="#98a2b3" />
            </button>
          </label>

          {error && <p style={styles.error}>{error}</p>}
          {message && <p style={styles.success}>{message}</p>}

          <button onClick={handleSubmit} disabled={loading} style={styles.button}>
            {loading && <Icon name="progress_activity" size={18} color="#ffffff" spin />}
            {loading ? "Please wait..." : isSignup ? "Sign up" : "Sign in"}
            {!loading && <Icon name="arrow_forward" size={18} color="#ffffff" />}
          </button>
        </div>

        <p style={styles.switchRow}>
          {isSignup ? "Already have an account? " : "Don't have an account? "}
          <button
            type="button"
            onClick={() => { setIsSignup(!isSignup); setError(null); setMessage(null); }}
            style={styles.switch}
          >
            {isSignup ? "Sign in" : "Sign up"}
          </button>
        </p>
      </div>
    </div>
  );
}

const styles = {
  screen: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "24px",
    background: `
      radial-gradient(ellipse 520px 380px at 0% 0%, rgba(186, 214, 255, 0.55), transparent 68%),
      radial-gradient(ellipse 560px 420px at 100% 100%, rgba(191, 216, 255, 0.42), transparent 70%),
      linear-gradient(180deg, #f8fafc 0%, #f4f7fb 100%)
    `,
  },
  card: {
    width: "100%",
    maxWidth: "440px",
    background: "#ffffff",
    borderRadius: "28px",
    padding: "42px 36px 32px",
    textAlign: "center",
  },
  brand: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "10px",
    marginBottom: "28px",
  },
  brandName: {
    fontSize: "22px",
    fontWeight: 700,
    color: "#1c2434",
    letterSpacing: "-0.03em",
  },
  title: {
    fontSize: "32px",
    fontWeight: 700,
    color: "#1c2434",
    letterSpacing: "-0.04em",
    marginBottom: "8px",
  },
  subtitle: {
    color: "#8b93a7",
    fontSize: "15px",
    marginBottom: "28px",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "14px",
    textAlign: "left",
  },
  field: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    background: "#f5f7fb",
    border: "1px solid #e7ebf3",
    borderRadius: "14px",
    padding: "0 14px",
    height: "52px",
  },
  input: {
    flex: 1,
    border: "none",
    background: "transparent",
    fontSize: "15px",
    color: "#1c2434",
    height: "100%",
  },
  eye: {
    border: "none",
    background: "transparent",
    display: "flex",
    padding: 0,
    cursor: "pointer",
  },
  error: {
    fontSize: "13px",
    color: "#dc2626",
    background: "#fee2e2",
    borderRadius: "12px",
    padding: "10px 12px",
  },
  success: {
    fontSize: "13px",
    color: "#16a34a",
    background: "#dcfce7",
    borderRadius: "12px",
    padding: "10px 12px",
  },
  button: {
    marginTop: "6px",
    height: "52px",
    border: "none",
    borderRadius: "999px",
    background: "#0ea5e9",
    color: "#ffffff",
    fontSize: "16px",
    fontWeight: 600,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px",
  },
  switchRow: {
    marginTop: "22px",
    fontSize: "14px",
    color: "#8b93a7",
  },
  switch: {
    border: "none",
    background: "transparent",
    color: "#0ea5e9",
    fontWeight: 600,
    fontSize: "14px",
    cursor: "pointer",
    padding: 0,
  },
};
