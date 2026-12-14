"use client";

// Step 4 account screen: approval status (pending/disabled get a
// clear explanation + catalog path), own profile editing
// (name/phone/company only — status and organization are
// admin-managed and enforced by the database guard trigger), and
// sign-out.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { BottomNav } from "@/components/BottomNav";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { sanitizeProfileSelfUpdate } from "@/lib/profile";
import { useCartStore } from "@/lib/store";
import { loadAccountState, type AccountState } from "@/lib/use-account";

const concreteStyle = {
  backgroundColor: "#161719",
  backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.06'/%3E%3C/svg%3E")`,
};

const inputClassName =
  "border-white/10 bg-[#161719] text-white placeholder:text-slate-500 focus:border-[#39FF14]/40";
const labelClassName =
  "text-xs font-semibold uppercase tracking-[0.2em] text-slate-400";

export default function AccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<AccountState | null>(null);
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadAccountState()
      .then((state) => {
        if (cancelled) return;
        if (!state.userId) {
          router.replace("/login");
          return;
        }
        setAccount(state);
        setFullName(state.profile?.fullName ?? "");
        setCompanyName(state.profile?.companyName ?? "");
        setPhone(state.profile?.phone ?? "");
      })
      .catch(() => {
        if (!cancelled) router.replace("/login");
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSave = async () => {
    if (!account?.userId) return;
    const validation = sanitizeProfileSelfUpdate({
      fullName,
      companyName,
      phone,
    });
    if (!validation.ok) {
      toast.error(validation.error);
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from("profiles")
        .update(validation.value)
        .eq("user_id", account.userId)
        .select("user_id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Profile row not found.");
      toast.success("Profile saved.");
      setAccount(await loadAccountState());
    } catch {
      toast.error("Could not save your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await supabase.auth.signOut();
      // The cart persists in localStorage; do not leave one
      // customer's cart for the next user of a shared device.
      useCartStore.getState().clearCart();
    } finally {
      router.replace("/login");
    }
  };

  const gate = account?.gate;
  const statusBadge =
    gate?.state === "approved"
      ? account?.isAdmin
        ? "Admin"
        : "Approved"
      : gate?.state === "disabled"
        ? "Disabled"
        : "Pending approval";

  return (
    <main className="min-h-[100dvh] p-4 pb-28 font-sans" style={concreteStyle}>
      <div className="mx-auto w-full max-w-[720px]">
        <h1 className="mt-2 text-2xl font-black uppercase tracking-[0.2em] text-[#dbe8f4]">
          Account
        </h1>

        {!account ? (
          <p className="mt-6 text-sm text-slate-400">Loading your account…</p>
        ) : (
          <div className="mt-6 space-y-4">
            <Card className="border border-white/10 bg-[#000000]/80 backdrop-blur-xl shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
              <CardHeader>
                <CardTitle className="text-lg font-extrabold uppercase tracking-widest text-white">
                  {gate?.state === "pending"
                    ? "Awaiting Approval"
                    : gate?.state === "disabled"
                      ? "Account Disabled"
                      : "Your Account"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] ${
                      gate?.state === "approved"
                        ? "bg-[#39FF14]/15 text-[#39FF14]"
                        : gate?.state === "disabled"
                          ? "bg-red-500/15 text-red-300"
                          : "bg-amber-400/15 text-amber-300"
                    }`}
                  >
                    {statusBadge}
                  </span>
                  <span className="text-slate-400">{account.email}</span>
                </div>

                {gate?.message && (
                  <p className="text-sm text-slate-300">{gate.message}</p>
                )}
                {gate?.state === "pending" && (
                  <p className="text-sm text-slate-400">
                    We will review your course details and activate
                    scanning and ordering once approved. No action is
                    needed from you.
                  </p>
                )}

                <div className="flex flex-col gap-2 sm:flex-row">
                  <Link href="/catalog" className="flex-1">
                    <Button className="h-10 w-full bg-[#007BFF] font-bold uppercase text-white hover:bg-[#0062cc]">
                      Browse the catalog
                    </Button>
                  </Link>
                  {gate?.state === "approved" && (
                    <Link href="/" className="flex-1">
                      <Button className="h-10 w-full bg-[#39FF14] font-bold uppercase text-black hover:bg-[#32e012]">
                        Scan a part
                      </Button>
                    </Link>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="border border-white/10 bg-[#000000]/80 backdrop-blur-xl shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
              <CardHeader>
                <CardTitle className="text-lg font-extrabold uppercase tracking-widest text-white">
                  Profile
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="account-name" className={labelClassName}>
                    Your Name
                  </label>
                  <Input
                    id="account-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className={inputClassName}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="account-company" className={labelClassName}>
                    Course / Company
                  </label>
                  <Input
                    id="account-company"
                    type="text"
                    autoComplete="organization"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className={inputClassName}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="account-phone" className={labelClassName}>
                    Phone
                  </label>
                  <Input
                    id="account-phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={inputClassName}
                  />
                </div>
                <Button
                  onClick={handleSave}
                  disabled={saving}
                  className="h-10 w-full bg-[#39FF14] font-bold uppercase tracking-widest text-black hover:bg-[#32e012] disabled:opacity-60"
                >
                  {saving ? "Saving…" : "Save Profile"}
                </Button>
              </CardContent>
            </Card>

            <Button
              onClick={handleSignOut}
              disabled={signingOut}
              variant="outline"
              className="h-10 w-full border-red-500/40 bg-transparent font-bold uppercase tracking-widest text-red-300 hover:bg-red-500/10 disabled:opacity-60"
            >
              {signingOut ? "Signing Out…" : "Sign Out"}
            </Button>
          </div>
        )}
      </div>

      <BottomNav />
    </main>
  );
}
