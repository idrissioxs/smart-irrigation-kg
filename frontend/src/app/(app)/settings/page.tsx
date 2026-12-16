"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Bell, CloudSun, Database, RotateCcw, Trash2 } from "lucide-react";
import { Button, Card, CardHeader, Modal, Toggle } from "@/components/ui";
import { PageHeader } from "@/components/ui";
import { api, ApiError, User } from "@/lib/api";
import { useAuth, useToast } from "@/lib/hooks";

export default function SettingsPage() {
  const { user, refresh, logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"reset" | "delete" | null>(null);
  if (!user) return null;
  const s = user.settings;

  const save = async (patch: Partial<User["settings"]>) => {
    try {
      await api("/users/me/settings", { method: "PUT", json: patch });
      await refresh();
      toast("Настройки сохранены");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Ошибка", "err");
    }
  };

  return (
    <>
      <PageHeader title="Настройки" subtitle="Источник погоды, уведомления и данные аккаунта" />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Погодные данные" icon={<CloudSun className="h-4 w-4" />} subtitle="Влияет на ET0, прогноз осадков и рекомендации" />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            {([
              ["live", "Реальная погода", "Open-Meteo: модельный прогноз и ET0 (Penman-Monteith). Бесплатно, без ключа. При недоступности — демо с пометкой."],
              ["demo", "Демо-погода", "Синтетические летние условия Чуйской долины для демонстрации. Не реальные данные."],
            ] as const).map(([v, t, d]) => (
              <button key={v} onClick={() => save({ weather_mode: v })} className={clsx("rounded-2xl border p-4 text-left transition", (s.weather_mode ?? "live") === v ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/15" : "border-stone-200 hover:border-stone-300")}>
                <p className="text-sm font-semibold">{t}</p>
                <p className="mt-1 text-xs text-stone-500">{d}</p>
              </button>
            ))}
            <p className="text-xs text-stone-500 sm:col-span-2">Сейчас декабрь: при реальной погоде большинство культур вне сезона, и система корректно не рекомендует полив. Для демонстрации летнего сценария используйте демо-погоду.</p>
          </div>
        </Card>
        <Card>
          <CardHeader title="Уведомления" icon={<Bell className="h-4 w-4" />} subtitle="Какие события создают уведомления" />
          <div className="divide-y divide-stone-100 px-5">
            <Toggle checked={s.notify_irrigation !== false} onChange={(v) => save({ notify_irrigation: v })} label="Рекомендации полива" desc="Когда полю нужен полив сейчас или в ближайшие 24 ч" />
            <Toggle checked={s.notify_anomaly !== false} onChange={(v) => save({ notify_anomaly: v })} label="Возможные потери воды" desc="Аномалии расхода и уровня воды" />
            <Toggle checked={s.notify_sensor !== false} onChange={(v) => save({ notify_sensor: v })} label="Состояние датчиков" desc="Датчик не передаёт данные, низкий уровень воды" />
            <Toggle checked={s.notify_weather !== false} onChange={(v) => save({ notify_weather: v })} label="Погода" desc="Ожидаемые осадки, из-за которых полив отложен" />
          </div>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Данные" icon={<Database className="h-4 w-4" />} />
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            {user.is_demo ? (
              <>
                <div>
                  <p className="text-sm font-medium">Сбросить демо-данные</p>
                  <p className="text-xs text-stone-500">Пересоздать 5 демо-полей, датчики, историю поливов. Удобно перед показом жюри.</p>
                </div>
                <Button variant="outline" onClick={() => setConfirm("reset")}><RotateCcw className="h-4 w-4" />Сбросить демо</Button>
              </>
            ) : (
              <>
                <div>
                  <p className="text-sm font-medium text-red-700">Удалить аккаунт</p>
                  <p className="text-xs text-stone-500">Удалит аккаунт, все поля, датчики и историю без возможности восстановления.</p>
                </div>
                <Button variant="danger" onClick={() => setConfirm("delete")}><Trash2 className="h-4 w-4" />Удалить аккаунт</Button>
              </>
            )}
          </div>
        </Card>
      </div>
      <Modal open={confirm !== null} onClose={() => setConfirm(null)} title={confirm === "reset" ? "Сбросить демо-данные?" : "Удалить аккаунт?"}>
        <p className="text-sm text-stone-600">{confirm === "reset" ? "Текущие демо-поля, показания и уведомления будут заменены исходным набором." : "Это действие необратимо: все ваши данные будут удалены."}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirm(null)}>Отмена</Button>
          <Button variant={confirm === "delete" ? "danger" : "primary"} loading={busy !== null} onClick={async () => {
            setBusy(confirm);
            try {
              if (confirm === "reset") {
                await api("/demo/reset", { method: "POST" });
                toast("Демо-данные пересозданы");
                setConfirm(null);
                router.push("/dashboard");
              } else {
                await api("/users/me", { method: "DELETE" });
                await logout();
              }
            } catch (e) { toast(e instanceof ApiError ? e.message : "Ошибка", "err"); } finally { setBusy(null); }
          }}>{confirm === "reset" ? "Сбросить" : "Удалить навсегда"}</Button>
        </div>
      </Modal>
    </>
  );
}
