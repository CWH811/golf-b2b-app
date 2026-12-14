"use client";

// Step 4 password reset landing page. The reset email links here
// (redirectTo must be in the Supabase Auth allowlist); the browser
// client exchanges the PKCE code for a recovery session, then
// updateUser sets the new password. The proxy lets this route
// through unauthenticated — there is no session cookie until the
// code exchange happens in the browser.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { validatePassword } from "@/lib/profile";

const inputClassName =
  "border-white/10 bg-[#161719] text-white placeholder:text-slate-500 focus:border-[#39FF14]/40";
const labelClassName =
  "text-xs font-semibold uppercase tracking-[0.2em] text-slate-400";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const checkSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!cancelled) setReady(Boolean(session));
    };
    void checkSession().catch(() => {
      if (!cancelled) setReady(false);
    });

    // The code exchange completes asynchronously; PASSWORD_RECOVERY
    // (or SIGNED_IN) tells us the recovery session is live.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (
        (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") &&
        session
      ) {
        setReady(true);
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async () => {
    const passwordError = validatePassword(password);
    if (passwordError) {
      setMessage(passwordError);
      return;
    }
    if (password !== confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setMessage(error.message);
        return;
      }
      toast.success("Password updated.");
      router.replace("/");
    } catch {
      setMessage("Could not update your password. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const emulatedConcreteStyle = {
    backgroundColor: "#161719",
    backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.06'/%3E%3C/svg%3E")`,
  };

  return (
    <main
      className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden"
      style={emulatedConcreteStyle}
    >
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-[#39FF14]/5 rounded-full blur-3xl pointer-events-none" />

      <Card className="w-full max-w-sm bg-[#1b1d20]/95 backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
        <CardHeader>
          <div className="flex justify-center mb-4">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[#39FF14]">GCore</p>
              <CardTitle className="text-2xl font-extrabold text-center uppercase tracking-widest text-white mt-1">
                New Password
              </CardTitle>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {ready === null ? (
            <p className="text-center text-sm text-slate-400">
              Verifying your reset link…
            </p>
          ) : ready === false ? (
            <>
              <p className="text-sm text-slate-300">
                This password reset link is invalid or has expired.
                Request a new one from the sign-in screen.
              </p>
              <Link href="/login" className="block">
                <Button className="w-full bg-[#39FF14] text-black font-bold uppercase tracking-widest hover:bg-[#32e012] h-10">
                  Back to Sign In
                </Button>
              </Link>
            </>
          ) : (
            <>
              {message && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
                >
                  {message}
                </div>
              )}
              <div className="space-y-2">
                <label htmlFor="new-password" className={labelClassName}>
                  New Password
                </label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClassName}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="confirm-password" className={labelClassName}>
                  Confirm Password
                </label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSubmit();
                  }}
                  className={inputClassName}
                />
              </div>
              <Button
                onClick={handleSubmit}
                disabled={saving}
                className="w-full bg-[#39FF14] text-black font-bold uppercase tracking-widest hover:bg-[#32e012] shadow-[0_0_15px_rgba(57,255,20,0.2)] transition-all h-10 disabled:opacity-60"
              >
                {saving ? "Updating…" : "Update Password"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
