"use client";

import Link from "next/link";
import { useState } from "react";
import clsx from "clsx";
import { AlertTriangle, Bell, CheckCheck, CloudRain, Cpu, Droplets, Info, ShieldAlert, Trash2 } from "lucide-react";
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner, Tabs } from "@/components/ui";
import { api, Notification } from "@/lib/api";
import { ago, dt } from "@/lib/format";
import { useApi } from "@/lib/hooks";

const ICON: Record<string, React.ElementType> = { irrigation: Droplets, anomaly: ShieldAlert, sensor: Cpu, weather: CloudRain, system: Info };

export default function NotificationsPage() {
  const [tab, setTab] = useState<"all" | "unread">("all");
  const { data, error, loading, reload } = useApi<Notification[]>("/notifications", { refreshMs: 20000 });
  const list = (data ?? []).filter((n) => tab === "all" || !n.is_read);
  const unread = (data ?? []).filter((n) => !n.is_read).length;

  const markRead = async (n: Notification) => {
    if (!n.is_read) await api(`/notifications/${n.id}/read`, { method: "POST" }).catch(() => {});
  };

  return (
    <>
      <PageHeader
        title="Уведомления"
        subtitle={`${unread} непрочитанных`}
        actions={
          <>
            <Tabs value={tab} onChange={setTab} items={[{ value: "all", label: "Все" }, { value: "unread", label: "Непрочитанные" }]} />
            <Button variant="outline" disabled={!unread} onClick={async () => { await api("/notifications/read-all", { method: "POST" }); reload(true); }}><CheckCheck className="h-4 w-4" />Прочитать все</Button>
          </>
        }
      />
      {loading && !data ? <Spinner /> : error && !data ? <ErrorBox error={error} onRetry={() => reload()} /> : !list.length ? (
        <Empty icon={<Bell className="h-6 w-6" />} title="Уведомлений нет" text="Здесь появятся рекомендации полива, предупреждения о потерях воды, проблемы с датчиками и погодные события." />
      ) : (
        <Card className="divide-y divide-stone-100">
          {list.map((n) => {
            const Icon = ICON[n.type] ?? AlertTriangle;
            const body = (
              <div className="flex min-w-0 flex-1 gap-3">
                <span className={clsx("mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl", n.severity === "critical" ? "bg-red-50 text-red-600" : n.severity === "warning" ? "bg-amber-50 text-amber-700" : "bg-brand-50 text-brand-700")}>
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0">
                  <p className={clsx("text-sm", !n.is_read ? "font-semibold text-stone-900" : "text-stone-700")}>{n.title}</p>
                  <p className="mt-0.5 text-sm text-stone-600">{n.message}</p>
                  <p className="mt-1 text-xs text-stone-400" title={dt(n.created_at)}>{ago(n.created_at)}</p>
                </div>
              </div>
            );
            return (
              <div key={n.id} className={clsx("flex items-start gap-3 px-5 py-4", !n.is_read && "bg-brand-50/40")}>
                {n.link ? <Link href={n.link} onClick={() => markRead(n)} className="flex min-w-0 flex-1 hover:opacity-80">{body}</Link> : <button className="flex min-w-0 flex-1 text-left" onClick={async () => { await markRead(n); reload(true); }}>{body}</button>}
                {!n.is_read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label="не прочитано" />}
                <button aria-label="Удалить уведомление" className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600" onClick={async () => { await api(`/notifications/${n.id}`, { method: "DELETE" }); reload(true); }}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </Card>
      )}
    </>
  );
}
