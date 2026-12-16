"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity, Bell, Bot, CloudSun, Droplets, Gauge, LayoutDashboard, LogOut, Map, Menu, Settings, ShieldAlert, User as UserIcon, X, BarChart3,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/hooks";
import { Lang, TKey, useI18n } from "@/lib/i18n";

export function Logo({ light = false, className }: { light?: boolean; className?: string }) {
  return (
    <span className={clsx("flex items-center gap-2 font-semibold tracking-tight", light ? "text-white" : "text-brand-900", className)}>
      <span className={clsx("grid h-8 w-8 place-items-center rounded-xl", light ? "bg-white/15" : "bg-brand-800")}>
        <Droplets className="h-4.5 w-4.5 text-lime-accent" strokeWidth={2.2} />
      </span>
      <span>
        Smart Irrigation <span className={light ? "text-lime-accent" : "text-brand-600"}>KG</span>
      </span>
    </span>
  );
}

const NAV: { href: string; key: TKey; icon: React.ElementType }[] = [
  { href: "/dashboard", key: "nav.dashboard", icon: LayoutDashboard },
  { href: "/fields", key: "nav.fields", icon: Map },
  { href: "/irrigation", key: "nav.irrigation", icon: Droplets },
  { href: "/sensors", key: "nav.sensors", icon: Activity },
  { href: "/analytics", key: "nav.analytics", icon: BarChart3 },
  { href: "/water-loss", key: "nav.waterLoss", icon: ShieldAlert },
  { href: "/weather", key: "nav.weather", icon: CloudSun },
  { href: "/assistant", key: "nav.assistant", icon: Bot },
];
const NAV2: { href: string; key: TKey; icon: React.ElementType }[] = [
  { href: "/notifications", key: "nav.notifications", icon: Bell },
  { href: "/profile", key: "nav.profile", icon: UserIcon },
  { href: "/settings", key: "nav.settings", icon: Settings },
];

function NavList({ onNav, unread }: { onNav?: () => void; unread: number }) {
  const path = usePathname();
  const { t } = useI18n();
  const item = (n: (typeof NAV)[number]) => {
    const active = path === n.href || path.startsWith(n.href + "/");
    const Icon = n.icon;
    return (
      <Link
        key={n.href}
        href={n.href}
        onClick={onNav}
        className={clsx(
          "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
          active ? "bg-white/12 font-medium text-white" : "text-brand-100/80 hover:bg-white/8 hover:text-white",
        )}
      >
        <Icon className={clsx("h-4.5 w-4.5", active && "text-lime-accent")} />
        <span className="flex-1">{t(n.key)}</span>
        {n.href === "/notifications" && unread > 0 && (
          <span className="rounded-full bg-lime-accent px-1.5 text-[11px] font-semibold text-brand-950">{unread}</span>
        )}
      </Link>
    );
  };
  return (
    <nav className="flex flex-1 flex-col gap-1">
      {NAV.map(item)}
      <div className="my-3 border-t border-white/10" />
      {NAV2.map(item)}
    </nav>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const path = usePathname();

  useEffect(() => {
    let alive = true;
    const load = () =>
      api<{ id: number }[]>("/notifications?unread_only=true")
        .then((x) => alive && setUnread(x.length))
        .catch(() => {});
    load();
    const id = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [path]);

  const sidebar = (onNav?: () => void) => (
    <div className="flex h-full flex-col gap-6 bg-brand-950 px-4 py-5">
      <Link href="/dashboard" onClick={onNav}>
        <Logo light />
      </Link>
      <NavList onNav={onNav} unread={unread} />
      <div className="rounded-xl bg-white/6 p-3">
        <p className="truncate text-sm font-medium text-white">{user?.full_name ?? "…"}</p>
        <p className="truncate text-xs text-brand-200/70">{user?.email}</p>
        <div className="mt-3 flex items-center justify-between">
          <select
            aria-label="Язык интерфейса"
            value={lang}
            onChange={(e) => setLang(e.target.value as Lang)}
            className="rounded-lg border border-white/15 bg-transparent px-2 py-1 text-xs text-brand-100"
          >
            <option className="text-black" value="ru">RU</option>
            <option className="text-black" value="ky">KY</option>
            <option className="text-black" value="en">EN</option>
          </select>
          <button onClick={logout} className="flex items-center gap-1.5 text-xs text-brand-100/80 hover:text-white">
            <LogOut className="h-3.5 w-3.5" /> {t("nav.logout")}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">{sidebar()}</aside>

      {/* mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-stone-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
        <button aria-label="Меню" onClick={() => setOpen(true)} className="rounded-lg p-1.5 hover:bg-stone-100">
          <Menu className="h-5 w-5" />
        </button>
        <Link href="/dashboard">
          <Logo className="text-sm" />
        </Link>
        <Link href="/notifications" aria-label="Уведомления" className="relative rounded-lg p-1.5 hover:bg-stone-100">
          <Bell className="h-5 w-5" />
          {unread > 0 && <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-red-500" />}
        </Link>
      </header>
      {open && (
        <div className="fixed inset-0 z-[1000] lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 shadow-xl">
            <button aria-label="Закрыть меню" onClick={() => setOpen(false)} className="absolute right-3 top-4 z-10 rounded-lg p-1 text-white/80">
              <X className="h-5 w-5" />
            </button>
            {sidebar(() => setOpen(false))}
          </div>
        </div>
      )}

      {user?.is_demo && (
        <div className="flex items-center gap-2 border-b border-violet-200 bg-violet-50 px-4 py-2 text-xs text-violet-900 lg:px-8">
          <Gauge className="h-3.5 w-3.5 shrink-0" />
          <span>
            {t("common.demoBanner")}{" "}
            <Link href="/settings" className="underline">
              Настройки
            </Link>
          </span>
        </div>
      )}
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
