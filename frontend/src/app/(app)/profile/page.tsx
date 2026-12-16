"use client";

import { useState } from "react";
import { KeyRound, UserRound } from "lucide-react";
import { Badge, Button, Card, CardHeader, Input, Label, PageHeader, Select, Stat } from "@/components/ui";
import { api, ApiError, Field, User } from "@/lib/api";
import { dt } from "@/lib/format";
import { useApi, useAuth, useToast } from "@/lib/hooks";
import { Lang, useI18n } from "@/lib/i18n";

const REGIONS = ["Чуйская", "Ошская", "Джалал-Абадская", "Баткенская", "Таласская", "Нарынская", "Иссык-Кульская"];
const ROLES: Record<string, string> = { farmer: "Фермер", agronomist: "Агроном", admin: "Администратор" };

export default function ProfilePage() {
  const { user, refresh } = useAuth();
  const { setLang } = useI18n();
  const toast = useToast();
  const fields = useApi<Field[]>("/fields");
  const [p, setP] = useState({ full_name: user?.full_name ?? "", phone: user?.phone ?? "", region: user?.region ?? "", language: user?.language ?? "ru" });
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [busy, setBusy] = useState<string | null>(null);
  if (!user) return null;

  return (
    <>
      <PageHeader title="Профиль" subtitle="Личные данные и безопасность" />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader title="Личные данные" icon={<UserRound className="h-4 w-4" />} />
          <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={async (e) => {
            e.preventDefault();
            setBusy("p");
            try {
              await api<User>("/users/me", { method: "PATCH", json: { ...p, phone: p.phone || null, region: p.region || null } });
              setLang(p.language as Lang);
              await refresh();
              toast("Профиль сохранён");
            } catch (e) { toast(e instanceof ApiError ? e.message : "Ошибка", "err"); } finally { setBusy(null); }
          }}>
            <label className="block sm:col-span-2"><Label>Имя и фамилия</Label><Input required minLength={2} value={p.full_name} onChange={(e) => setP({ ...p, full_name: e.target.value })} /></label>
            <label className="block"><Label>Email</Label><Input value={user.email} disabled /></label>
            <label className="block"><Label>Телефон</Label><Input value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} placeholder="+996" /></label>
            <label className="block"><Label>Область</Label><Select value={p.region} onChange={(e) => setP({ ...p, region: e.target.value })}><option value="">—</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</Select></label>
            <label className="block"><Label>Язык интерфейса</Label><Select value={p.language} onChange={(e) => setP({ ...p, language: e.target.value as Lang })}><option value="ru">Русский</option><option value="ky">Кыргызча (частично)</option><option value="en">English (partial)</option></Select></label>
            <div className="sm:col-span-2"><Button type="submit" loading={busy === "p"}>Сохранить</Button></div>
          </form>
        </Card>
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Роль" value={<span className="text-lg">{ROLES[user.role] ?? user.role}</span>} hint={user.is_demo ? <Badge className="bg-violet-100 text-violet-800">демо-аккаунт</Badge> : undefined} />
            <Stat label="Полей" value={fields.data?.length ?? "—"} hint={`с ${dt(user.created_at).split(",")[0]}`} />
          </div>
          <Card>
            <CardHeader title="Смена пароля" icon={<KeyRound className="h-4 w-4" />} />
            <form className="space-y-3 p-5" onSubmit={async (e) => {
              e.preventDefault();
              setBusy("pw");
              try {
                await api("/users/me/password", { method: "POST", json: pw });
                setPw({ current_password: "", new_password: "" });
                toast("Пароль изменён");
              } catch (e) { toast(e instanceof ApiError ? e.message : "Ошибка", "err"); } finally { setBusy(null); }
            }}>
              {user.is_demo && <p className="rounded-xl bg-violet-50 px-3 py-2 text-xs text-violet-900">Пароль демо-аккаунта изменить нельзя.</p>}
              <label className="block"><Label>Текущий пароль</Label><Input type="password" required autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></label>
              <label className="block"><Label hint="мин. 8, буквы и цифры">Новый пароль</Label><Input type="password" required minLength={8} autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></label>
              <Button type="submit" variant="outline" loading={busy === "pw"} disabled={user.is_demo}>Изменить пароль</Button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
