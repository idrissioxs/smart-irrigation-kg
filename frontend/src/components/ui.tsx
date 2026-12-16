"use client";

import clsx from "clsx";
import Link from "next/link";
import { Loader2, X } from "lucide-react";
import { useEffect } from "react";
import { PROVENANCE } from "@/lib/format";

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx("rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,20,0.04)]", className)} {...p}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action, icon }: { title: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-stone-100 px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon && <div className="mt-0.5 text-brand-700">{icon}</div>}
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-stone-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-stone-500">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  href?: string;
};

export function Button({ variant = "primary", size = "md", loading, className, children, href, disabled, ...p }: BtnProps) {
  const cls = clsx(
    "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap",
    {
      primary: "bg-brand-800 text-white hover:bg-brand-900",
      secondary: "bg-brand-50 text-brand-800 hover:bg-brand-100",
      outline: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50",
      ghost: "text-stone-600 hover:bg-stone-100",
      danger: "bg-red-600 text-white hover:bg-red-700",
    }[variant],
    { sm: "h-8 px-3 text-xs", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base" }[size],
    className,
  );
  if (href)
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  return (
    <button className={cls} disabled={disabled || loading} {...p}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Badge({ className, children, title }: { className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", className)}>
      {children}
    </span>
  );
}

export function ProvBadge({ p }: { p?: string | null }) {
  if (!p) return null;
  const v = PROVENANCE[p] ?? { label: p, cls: "bg-stone-100 text-stone-600", hint: "" };
  return (
    <Badge className={v.cls} title={v.hint}>
      {v.label}
    </Badge>
  );
}

export function SimBadge() {
  return <ProvBadge p="simulated" />;
}

export function Stat({ label, value, unit, hint, icon, tone = "default" }: { label: string; value: React.ReactNode; unit?: string; hint?: React.ReactNode; icon?: React.ReactNode; tone?: "default" | "green" | "amber" | "red" }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-stone-500">{label}</p>
        {icon && (
          <span className={clsx("rounded-lg p-1.5", { default: "bg-stone-100 text-stone-600", green: "bg-brand-50 text-brand-700", amber: "bg-amber-50 text-amber-700", red: "bg-red-50 text-red-700" }[tone])}>
            {icon}
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-stone-900 tabular">
        {value}
        {unit && <span className="ml-1 text-sm font-normal text-stone-500">{unit}</span>}
      </p>
      {hint && <div className="mt-1 text-xs text-stone-500">{hint}</div>}
    </Card>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-stone-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ label = "Загрузка…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-stone-500">
      <Loader2 className="h-5 w-5 animate-spin text-brand-600" /> {label}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <Card className="flex flex-col items-start gap-3 border-red-200 bg-red-50 p-5 text-sm text-red-800">
      <p>{error}</p>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Повторить
        </Button>
      )}
    </Card>
  );
}

export function Empty({ title, text, action, icon }: { title: string; text?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      {icon && <div className="rounded-2xl bg-brand-50 p-3 text-brand-700">{icon}</div>}
      <h3 className="font-semibold text-stone-900">{title}</h3>
      {text && <p className="max-w-md text-sm text-stone-500">{text}</p>}
      {action}
    </Card>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1500] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={clsx("max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-stone-100 bg-white px-5 py-4">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Закрыть" className="rounded-lg p-1 text-stone-500 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <span className="mb-1.5 block text-xs font-medium text-stone-700">
      {children}
      {hint && <span className="ml-1 font-normal text-stone-400">{hint}</span>}
    </span>
  );
}

const inputCls =
  "h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20";

export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={clsx(inputCls, p.className)} />;
}
export function Select(p: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={clsx(inputCls, "pr-8", p.className)} />;
}
export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={clsx(inputCls, "h-auto min-h-20 py-2", p.className)} />;
}

export function Toggle({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <span>
        <span className="block text-sm font-medium text-stone-900">{label}</span>
        {desc && <span className="block text-xs text-stone-500">{desc}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={clsx("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors", checked ? "bg-brand-600" : "bg-stone-300")}
      >
        <span className={clsx("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
      </button>
    </label>
  );
}

export function Meter({ value, max = 100, threshold, className }: { value: number; max?: number; threshold?: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const color = pct < 35 ? "bg-red-500" : pct < 60 ? "bg-amber-500" : "bg-brand-500";
  return (
    <div className={clsx("relative h-2 w-full overflow-hidden rounded-full bg-stone-100", className)}>
      <div className={clsx("h-full rounded-full transition-all", color)} style={{ width: `${pct}%` }} />
      {threshold !== undefined && <div className="absolute top-0 h-full w-0.5 bg-stone-700/60" style={{ left: `${(threshold / max) * 100}%` }} />}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-xl bg-stone-100 p-1" role="tablist">
      {items.map((i) => (
        <button
          key={i.value}
          role="tab"
          aria-selected={value === i.value}
          onClick={() => onChange(i.value)}
          className={clsx("rounded-lg px-3 py-1.5 text-xs font-medium transition", value === i.value ? "bg-white text-stone-900 shadow-sm" : "text-stone-600 hover:text-stone-900")}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}
