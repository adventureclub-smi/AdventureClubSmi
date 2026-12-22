"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Eye, EyeOff, User, Lock, KeyRound } from "lucide-react";
import styles from "./LoginForm.module.scss";

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // "password" = the normal login; "code" = a 6-digit code emailed to them,
  // for anyone who has forgotten their password.
  const [mode, setMode] = useState<"password" | "code">("password");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [codeMessage, setCodeMessage] = useState("");
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const [formData, setFormData] = useState({
    identifier: "",
    password: "",
  });

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();

    if (mode === "code") {
      if (codeSent) await verifyCode();
      else await requestCode();
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...formData, rememberMe }),
      });

      const data = await res.json();

      if (!res.ok) {
        alert(data.message);
        setLoading(false);
        return;
      }

      finishLogin(data);
    } catch (error) {
      console.error(error);
      alert("Something went wrong.");
    }

    setLoading(false);
  };

  function finishLogin(data: { user?: { clubRole?: string } }) {
      // Only ever honor an internal /dashboard or /treks path — anything else
      // (a bare "/", a scheme-relative "//evil.com", an external URL) falls
      // back to the normal role-based destination instead of trusting a
      // query param. /treks is here so "Continue with NAVIRA Account" on a
      // workshop page can return you to that same page after logging in.
      const redirect = searchParams.get("redirect");
      const safeRedirect =
        redirect?.startsWith("/dashboard") ||
        redirect?.startsWith("/treks/") ||
        redirect?.startsWith("/student/payments/")
          ? redirect
          : null;

      router.push(safeRedirect || (data.user?.clubRole === "Admin" ? "/admin" : "/dashboard"));
      router.refresh();
  }

  async function requestCode() {
    if (!formData.identifier.trim()) {
      setCodeMessage("Enter your email, phone number or NAVIRA ID first.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: formData.identifier }),
      });
      const data = await res.json();
      setCodeMessage(data.message);
      if (res.ok) {
        setCodeSent(true);
        setCode("");
      }
      setResendIn(60);
    } catch (error) {
      console.error(error);
      setCodeMessage("Something went wrong. Please try again.");
    }
    setLoading(false);
  }

  async function verifyCode() {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: formData.identifier, code, rememberMe }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCodeMessage(data.message);
        setLoading(false);
        return;
      }
      finishLogin(data);
    } catch (error) {
      console.error(error);
      setCodeMessage("Something went wrong. Please try again.");
    }
    setLoading(false);
  }

  function switchMode(next: "password" | "code") {
    setMode(next);
    setCodeSent(false);
    setCode("");
    setCodeMessage("");
  }

  return (
    <form
      className={styles.form}
      onSubmit={handleSubmit}
    >
      {/* Email / Phone / Club ID */}

      <div className={styles.inputGroup}>
        <User size={20} className={styles.icon} />

        <input
          type="text"
          name="identifier"
          placeholder="Email / Phone / NAVIRA ID"
          value={formData.identifier}
          onChange={handleChange}
          required
        />
      </div>

      {mode === "password" ? (
      <>
      {/* Password */}

      <div className={styles.inputGroup}>
        <Lock size={20} className={styles.icon} />

        <input
          type={showPassword ? "text" : "password"}
          name="password"
          placeholder="Password"
          value={formData.password}
          onChange={handleChange}
          required
        />

        <button
          type="button"
          className={styles.eye}
          onClick={() =>
            setShowPassword(!showPassword)
          }
        >
          {showPassword ? (
            <EyeOff size={20} />
          ) : (
            <Eye size={20} />
          )}
        </button>
      </div>

      <div className={styles.options}>
        <label>
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
          />
          Remember me
        </label>

        <Link href="/forgot-password">
          Forgot Password?
        </Link>
      </div>

      <button
        type="submit"
        className={styles.loginBtn}
        disabled={loading}
      >
        {loading ? "Logging in..." : "Login"}
      </button>

      <button type="button" className={styles.switchMode} onClick={() => switchMode("code")}>
        <KeyRound size={16} /> Forgot your password? Login with a code sent to your email
      </button>
      </>
      ) : (
      <>
        {codeSent && (
          <div className={styles.inputGroup}>
            <KeyRound size={20} className={styles.icon} />
            <input
              type="text"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder="6-digit code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              autoFocus
              required
            />
          </div>
        )}

        {codeMessage && (
          <p className={styles.codeMessage} role="status">
            {codeMessage}
          </p>
        )}

        <button type="submit" className={styles.loginBtn} disabled={loading || (codeSent && code.length !== 6)}>
          {loading ? "Please wait..." : codeSent ? "Log in with code" : "Email me a login code"}
        </button>

        <div className={styles.codeActions}>
          {codeSent && (
            <button type="button" onClick={requestCode} disabled={loading || resendIn > 0}>
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
            </button>
          )}
          <button type="button" onClick={() => switchMode("password")}>
            Use password instead
          </button>
        </div>
      </>
      )}

      <p className={styles.signup}>
        Don&apos;t have an account?{" "}
        <Link href="/signup">
          Create one
        </Link>
      </p>
    </form>
  );
}