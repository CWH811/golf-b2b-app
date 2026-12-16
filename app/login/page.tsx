"use client";

// Step 4 auth screen: sign in, approval-based sign up (name,
// course/company, phone), and forgot-password. The old "Admin
// Login" toggle is gone — admins are detected server-side
// (is_admin) and routed to /admin automatically, so customers
// never see admin affordances. Pending/disabled accounts land on
// /account with a clear status screen. All feedback is in-app
// (inline message + toast); no browser alerts.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { validateSignupInput } from "@/lib/profile";
import { loadAccountState, postSignInPath } from "@/lib/use-account";
import { notifySignupRequest as notifySignupRequestAlert } from "@/lib/signup-alert";

type Mode = "sign-in" | "sign-up" | "forgot";

const inputClassName =
  "border-white/10 bg-[#161719] text-white placeholder:text-slate-500 focus:border-[#39FF14]/40";
const labelClassName =
  "text-xs font-semibold uppercase tracking-[0.2em] text-slate-400";


// Fire the signup-request admin alert (server verifies the
// profile is still pending, rate-limits, and dedupes — see
// app/api/notifications/signup-request and lib/signup-alert).
// Fire-and-forget: signup/approval never depends on email, and
// the local throttle flag is only written after the server
// reports the alert sent/deduped (and expires after 24h), so a
// pre-Resend failure cannot permanently swallow the alert.
function notifySignupRequest(userId: string | null | undefined) {
  void notifySignupRequestAlert(userId).catch(() => {});
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  // Landing-page CTAs deep-link here: /login?mode=signup opens the
  // request-access form directly. Read from window.location (not
  // useSearchParams) so the page needs no Suspense boundary.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const mode = new URLSearchParams(window.location.search).get("mode");
      if (mode === "signup") setMode("sign-up");
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  // Returning from a signup-confirmation email link lands here
  // with a session (the browser client exchanges the code). Route
  // by account state instead of showing the sign-in form again.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      const state = await loadAccountState();
      if (!cancelled && state.userId) {
        // Return from the email-confirmation link: the account
        // was just created and is pending, so alert the admin.
        // Bounded to fresh profiles so a long-pending account
        // signing in again does not re-alert; server + local
        // dedupe make repeats harmless regardless.
        const createdAt = state.profile?.createdAt
          ? Date.parse(state.profile.createdAt)
          : NaN;
        if (
          state.gate.state === "pending" &&
          Number.isFinite(createdAt) &&
          Date.now() - createdAt < 7 * 24 * 60 * 60 * 1000
        ) {
          notifySignupRequest(state.userId);
        }
        router.replace(postSignInPath(state));
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setMessage(null);
  };

  const handleSignIn = async () => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      setMessage({ kind: "error", text: error.message });
      return;
    }
    // Best-effort CRM sync, now that we are authenticated. The route
    // only ever syncs the signed-in user's own email. Fire-and-forget
    // with keepalive so navigation can't cancel it, and sign-in must
    // succeed regardless of CRM availability.
    fetch("/api/crm/sync-contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags: ["GCore Login"], source: "GCore Login" }),
      keepalive: true,
    }).catch(() => {});
    const state = await loadAccountState();
    router.push(postSignInPath(state));
  };

  const handleSignUp = async () => {
    const validation = validateSignupInput({
      fullName,
      companyName,
      phone,
      email,
      password,
    });
    if (!validation.ok) {
      const firstError = Object.values(validation.errors)[0];
      setMessage({
        kind: "error",
        text: firstError ?? "Please check the form and try again.",
      });
      return;
    }
    const { data, error } = await supabase.auth.signUp({
      email: validation.value.email,
      password: validation.value.password,
      options: {
        // Confirmation links return to /login, where the session is
        // exchanged and the account is routed by approval state.
        // This URL must be in the Supabase Auth redirect allowlist.
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          full_name: validation.value.fullName,
          company_name: validation.value.companyName,
          phone: validation.value.phone,
        },
      },
    });
    if (error) {
      setMessage({ kind: "error", text: error.message });
      return;
    }
    if (data.session) {
      // Email confirmation is off: signed in immediately, account
      // pending approval. Alert the admin (best-effort).
      notifySignupRequest(data.user?.id);
      toast.success("Account created — awaiting approval.");
      router.push("/account");
    } else {
      setMessage({
        kind: "success",
        text: "Check your email for the confirmation link. After confirming, your account will be awaiting approval — you can browse the catalog while you wait.",
      });
      setMode("sign-in");
    }
  };

  const handleForgot = async () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setMessage({ kind: "error", text: "Please enter your email." });
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
      // Must be in the Supabase Auth redirect allowlist.
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      setMessage({ kind: "error", text: error.message });
      return;
    }
    setMessage({
      kind: "success",
      text: "If an account exists for that email, a password reset link is on its way.",
    });
  };

  const handleSubmit = async () => {
    setLoading(true);
    setMessage(null);
    try {
      if (mode === "sign-up") await handleSignUp();
      else if (mode === "forgot") await handleForgot();
      else await handleSignIn();
    } catch {
      setMessage({
        kind: "error",
        text: "Something went wrong. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  };

  const emulatedConcreteStyle = {
    backgroundColor: "#161719",
    backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.06'/%3E%3C/svg%3E")`,
  };

  const title =
    mode === "sign-up"
      ? "Create Account"
      : mode === "forgot"
        ? "Reset Password"
        : "Sign In";
  const submitLabel =
    mode === "sign-up"
      ? "Sign Up"
      : mode === "forgot"
        ? "Send Reset Link"
        : "Sign In";
  const loadingLabel =
    mode === "sign-up"
      ? "Creating…"
      : mode === "forgot"
        ? "Sending…"
        : "Signing In…";

  return (
    <main
      className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden"
      style={emulatedConcreteStyle}
    >
      {/* Ambient glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-[#39FF14]/5 rounded-full blur-3xl pointer-events-none" />

      <Card className="w-full max-w-sm bg-[#1b1d20]/95 backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
        <CardHeader>
          <div className="flex justify-center mb-4">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[#39FF14]">GCore</p>
              <CardTitle className="text-2xl font-extrabold text-center uppercase tracking-widest text-white mt-1">
                {title}
              </CardTitle>
              {mode === "sign-up" && (
                <p className="mt-2 text-xs text-slate-400">
                  Accounts are approved by GCore before scanning and
                  ordering unlock. You can browse the catalog while you
                  wait.
                </p>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {message && (
            <div
              role={message.kind === "error" ? "alert" : "status"}
              className={`rounded-xl border px-4 py-3 text-sm ${
                message.kind === "error"
                  ? "border-red-500/40 bg-red-500/10 text-red-300"
                  : "border-[#39FF14]/30 bg-[#39FF14]/10 text-[#dfffe2]"
              }`}
            >
              {message.text}
            </div>
          )}

          {mode === "sign-up" && (
            <>
              <div className="space-y-2">
                <label htmlFor="full-name" className={labelClassName}>Your Name</label>
                <Input
                  id="full-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Jane Smith"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputClassName}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="company-name" className={labelClassName}>Course / Company</label>
                <Input
                  id="company-name"
                  type="text"
                  autoComplete="organization"
                  placeholder="Pine Valley Golf Club"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className={inputClassName}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="phone" className={labelClassName}>Phone</label>
                <Input
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="(555) 555-5555"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={inputClassName}
                />
              </div>
            </>
          )}

          <div className="space-y-2">
            <label htmlFor="email" className={labelClassName}>Email</label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClassName}
            />
          </div>

          {mode !== "forgot" && (
            <div className="space-y-2">
              <label htmlFor="password" className={labelClassName}>Password</label>
              <Input
                id="password"
                type="password"
                autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSubmit();
                }}
                className={inputClassName}
              />
            </div>
          )}

          <Button
            onClick={handleSubmit}
            disabled={loading}
            className="w-full bg-[#39FF14] text-black font-bold uppercase tracking-widest hover:bg-[#32e012] shadow-[0_0_15px_rgba(57,255,20,0.2)] transition-all h-10 disabled:opacity-60"
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="inline-block w-4 h-4 rounded-full border-2 border-black border-t-transparent animate-spin" />
                {loadingLabel}
              </span>
            ) : (
              submitLabel
            )}
          </Button>

          {mode === "sign-in" && (
            <button
              type="button"
              className="block w-full text-center text-sm cursor-pointer text-slate-400 hover:text-[#39FF14] transition"
              onClick={() => switchMode("forgot")}
            >
              Forgot your password?
            </button>
          )}

          <button
            type="button"
            className="block w-full text-center text-sm cursor-pointer text-slate-400 hover:text-[#39FF14] transition"
            onClick={() =>
              switchMode(mode === "sign-in" ? "sign-up" : "sign-in")
            }
          >
            {mode === "sign-up"
              ? "Already have an account? Sign In"
              : mode === "forgot"
                ? "Back to Sign In"
                : "Need an account? Sign Up"}
          </button>

          <p className="text-center text-xs text-slate-500">
            <Link href="/" className="hover:text-[#39FF14]">About GCore</Link>
            {" · "}
            <Link href="/terms" className="hover:text-[#39FF14]">Terms</Link>
            {" · "}
            <Link href="/privacy" className="hover:text-[#39FF14]">Privacy</Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
