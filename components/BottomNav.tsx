"use client";

// Step 4: the Admin tab only renders for admins (checked via the
// is_admin RPC; hidden until confirmed so customers never see it).
// Actual admin access stays server-gated — this is display only.
// The Account tab carries profile/status/sign-out for everyone.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Camera, ClipboardList, LayoutGrid, User } from "lucide-react";
import { useAccount } from "@/lib/use-account";

const BASE_NAV_ITEMS = [
  { href: "/", label: "Scanner", icon: Camera },
  { href: "/catalog", label: "Catalog", icon: BookOpen },
  { href: "/history", label: "Orders", icon: ClipboardList },
  { href: "/account", label: "Account", icon: User },
] as const;

const ADMIN_NAV_ITEM = { href: "/admin", label: "Admin", icon: LayoutGrid } as const;

export function BottomNav({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  const { isAdmin } = useAccount();
  const navItems = isAdmin
    ? [...BASE_NAV_ITEMS, ADMIN_NAV_ITEM]
    : [...BASE_NAV_ITEMS];

  return (
    <nav
      className={`fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around gap-1 border-t border-white/10 bg-[#0b0c0d]/95 px-2 pt-2 backdrop-blur-md ${className}`}
      style={{ paddingBottom: "calc(0.5rem + env(safe-area-inset-bottom))" }}
    >
      {navItems.map(({ href, label, icon: Icon }) => {
        const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);

        return (
          <Link
            key={href}
            href={href}
            aria-current={isActive ? "page" : undefined}
            className={`flex flex-1 flex-col items-center justify-center gap-1 rounded-2xl py-2 transition-colors ${
              isActive
                ? "bg-[#39FF14] shadow-[0_0_20px_rgba(57,255,20,0.35)]"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Icon
              className={`h-5 w-5 ${isActive ? "text-black" : "text-slate-400"}`}
              strokeWidth={2.25}
            />
            <span
              className={`text-[0.65rem] font-bold uppercase tracking-[0.14em] ${
                isActive ? "text-black" : "text-slate-400"
              }`}
            >
              {label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
