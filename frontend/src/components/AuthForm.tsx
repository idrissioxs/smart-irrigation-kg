"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/AppShell";
import DemoLoginButton, { DEMO } from "@/components/DemoLoginButton";
import { Button, Input, Label, Select } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

const REGIONS = ["Чуйская", "Ошская", "Джалал-Абадская", "Баткенская", "Таласская", "Нарынская", "Иссык-Кульская"];

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  const [form, setForm] = useState({ email: "", password: "", full_name: "", region: "Чуйская", phone: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      if (mode === "login") await api("/auth/login", { method: "POST", json: { email: form.email, password: form.password } });
      else
        await api("/auth/register", {
          method: "POST",
          json: { email: form.email, password: form.password, full_name: form.full_name, region: form.region, phone: form.phone || null },
        });
      router.push(mode === "register" ? "/fields/new" : safeNext);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Ошибка");
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-brand-950 p-10 text-white lg:flex">
        <Link href="/">
          <Logo light />
        </Link>
        <div>
          <p className="text-3xl font-semibold leading-tight">Точный полив на основе данных — для каждого поля Кыргызстана.</p>
          <p className="mt-4 text-brand-100/80">FAO-56 · IoT-датчики · прогноз погоды · обнаружение потерь воды</p>
        </div>
        <p className="text-xs text-brand-200/60">Smart Irrigation KG · MVP</p>
      </div>
      <div className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <Link href="/" className="lg:hidden">
            <Logo />
          </Link>
          <h1 className="mt-8 text-2xl font-semibold tracking-tight">{mode === "login" ? "Вход в систему" : "Создать аккаунт"}</h1>
          <p className="mt-1 text-sm text-stone-500">
            {mode === "login" ? "Нет аккаунта? " : "Уже есть аккаунт? "}
            <Link className="font-medium text-brand-700 hover:underline" href={mode === "login" ? "/register" : "/login"}>
              {mode === "login" ? "Зарегистрируйтесь" : "Войдите"}
            </Link>
          </p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            {mode === "register" && (
              <label className="block">
                <Label>Имя и фамилия</Label>
                <Input required minLength={2} value={form.full_name} onChange={set("full_name")} autoComplete="name" />
              </label>
            )}
            <label className="block">
              <Label>Email</Label>
              <Input type="email" required value={form.email} onChange={set("email")} autoComplete="email" />
            </label>
            <label className="block">
              <Label hint={mode === "register" ? "мин. 8 символов, буквы и цифры" : undefined}>Пароль</Label>
              <Input type="password" required minLength={mode === "register" ? 8 : 1} value={form.password} onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} />
            </label>
            {mode === "register" && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <Label>Область</Label>
                  <Select value={form.region} onChange={set("region")}>
                    {REGIONS.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </Select>
                </label>
                <label className="block">
                  <Label hint="необяз.">Телефон</Label>
                  <Input value={form.phone} onChange={set("phone")} placeholder="+996" autoComplete="tel" />
                </label>
              </div>
            )}
            {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{err}</p>}
            <Button type="submit" className="w-full" size="lg" loading={busy}>
              {mode === "login" ? "Войти" : "Зарегистрироваться"}
            </Button>
          </form>
          <div className="mt-8 rounded-2xl border border-violet-200 bg-violet-50 p-4">
            <p className="text-sm font-medium text-violet-900">Демо-аккаунт</p>
            <p className="mt-1 text-xs text-violet-800">
              {DEMO.email} / {DEMO.password} — 5 полей с симулированными датчиками.
            </p>
            <DemoLoginButton className="mt-3 inline-flex h-9 items-center gap-2 rounded-xl bg-violet-700 px-4 text-sm font-medium text-white hover:bg-violet-800 disabled:opacity-60" />
          </div>
        </div>
      </div>
    </div>
  );
}
