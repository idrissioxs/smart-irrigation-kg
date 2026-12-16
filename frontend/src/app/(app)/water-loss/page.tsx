"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { Radar, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, CardHeader, Empty, ErrorBox, PageHeader, Select, Spinner, Stat, Tabs } from "@/components/ui";
import { Anomaly, api, ApiError, Field } from "@/lib/api";
import { ANOMALY_STATUS, confidenceLabel, dt, nf } from "@/lib/format";
import { useApi, useToast } from "@/lib/hooks";

function ConfidenceBar({ c }: { c: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-stone-100">
        <div className={clsx("h-full rounded-full", c >= 0.7 ? "bg-red-500" : c >= 0.45 ? "bg-amber-500" : "bg-stone-400")} style={{ width: `${c * 100}%` }} />
      </div>
      <span className="text-xs text-stone-600">{confidenceLabel(c)} · {Math.round(c * 100)}%</span>
    </div>
  );
}

function WaterLossInner() {
  const params = useSearchParams();
  const focus = Number(params.get("anomaly")) || null;
  const toast = useToast();
  const [status, setStatus] = useState<"active" | "all">("active");
  const [fieldId, setFieldId] = useState("");
  const fields = useApi<Field[]>("/fields");
  const { data, error, loading, reload } = useApi<Anomaly[]>(`/anomalies${fieldId ? `?field_id=${fieldId}` : ""}`, { refreshMs: 20000 });
  const [scanning, setScanning] = useState(false);
  const fname = (id: number) => fields.data?.find((f) => f.id === id)?.name ?? `Поле #${id}`;

  const list = (data ?? []).filter((a) => status === "all" || a.status === "open" || a.status === "acknowledged");
  const open = (data ?? []).filter((a) => a.status === "open");

  const setSt = async (a: Anomaly, s: Anomaly["status"]) => {
    try {
      await api(`/anomalies/${a.id}`, { method: "PATCH", json: { status: s } });
      toast(`Статус: ${ANOMALY_STATUS[s]}`);
      reload(true);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Ошибка", "err");
    }
  };
  const scan = async () => {
    setScanning(true);
    try {
      const ids = fieldId ? [Number(fieldId)] : (fields.data ?? []).map((f) => f.id);
      let n = 0;
      for (const id of ids) n += (await api<Anomaly[]>(`/fields/${id}/anomalies/scan`, { method: "POST" })).length;
      toast(n ? `Проверка завершена: найдено ${n}` : "Проверка завершена: новых аномалий нет");
      reload(true);
    } finally {
      setScanning(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Обнаружение потерь воды"
        subtitle="Анализ расхода, времени подачи, резких изменений и разницы ожидаемого и фактического объёма"
        actions={
          <>
            <Select aria-label="Поле" value={fieldId} onChange={(e) => setFieldId(e.target.value)} className="w-52">
              <option value="">Все поля</option>
              {fields.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
            <Button onClick={scan} loading={scanning}><Radar className="h-4 w-4" />Проверить сейчас</Button>
          </>
        }
      />
      <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <b>Важно:</b> система показывает <i>возможные</i> потери с уровнем уверенности. Это не доказанная утечка — подтвердите осмотром канала/трубопровода или контрольным замером.
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Открытые" value={open.length} tone={open.length ? "red" : "green"} icon={<ShieldAlert className="h-4 w-4" />} />
        <Stat label="Высокая уверенность" value={open.filter((a) => a.confidence >= 0.7).length} />
        <Stat label="Оценка потерь (открытые)" value={nf(open.reduce((s, a) => s + (a.estimated_loss_m3 ?? 0), 0))} unit="м³" hint="ориентировочно" />
        <Stat label="Устранено" value={(data ?? []).filter((a) => a.status === "resolved").length} tone="green" icon={<ShieldCheck className="h-4 w-4" />} />
      </div>
      <div className="mb-3"><Tabs value={status} onChange={setStatus} items={[{ value: "active", label: "Активные" }, { value: "all", label: "Все" }]} /></div>
      {loading && !data ? <Spinner /> : error && !data ? <ErrorBox error={error} onRetry={() => reload()} /> : !list.length ? (
        <Empty icon={<ShieldCheck className="h-6 w-6" />} title="Аномалий не обнаружено" text="Подсказка для демо: на странице поля в симуляторе запустите полив и нажмите «Аномалия расхода», затем «Шаг симуляции»." />
      ) : (
        <div className="space-y-3">
          {list.map((a) => (
            <Card key={a.id} className={clsx("p-5", focus === a.id && "ring-2 ring-brand-500/30")}>
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{a.title}</h3>
                    <Badge className="bg-stone-100 text-stone-700">{ANOMALY_STATUS[a.status]}</Badge>
                    {a.is_simulated_data && <Badge className="bg-violet-100 text-violet-800">симулированные данные</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-stone-500">{fname(a.field_id)} · обнаружено {dt(a.detected_at)}</p>
                  <p className="mt-3 text-sm leading-relaxed text-stone-700">{a.description}</p>
                  <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs text-stone-600">
                    <span>Уверенность: <ConfidenceBar c={a.confidence} /></span>
                    {a.expected_value !== null && <span>Ожидалось: <b className="tabular">{nf(a.expected_value, 1)} {a.unit}</b></span>}
                    {a.actual_value !== null && <span>Факт: <b className="tabular">{nf(a.actual_value, 1)} {a.unit}</b></span>}
                    {a.estimated_loss_m3 !== null && <span>Оценка потерь: <b className="tabular">~{nf(a.estimated_loss_m3)} м³</b></span>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 md:flex-col">
                  {a.status === "open" && <Button size="sm" variant="secondary" onClick={() => setSt(a, "acknowledged")}>Принять в работу</Button>}
                  {a.status !== "resolved" && <Button size="sm" variant="outline" onClick={() => setSt(a, "resolved")}>Устранено</Button>}
                  {a.status !== "false_alarm" && a.status !== "resolved" && <Button size="sm" variant="ghost" onClick={() => setSt(a, "false_alarm")}>Ложное срабатывание</Button>}
                  {(a.status === "resolved" || a.status === "false_alarm") && <Button size="sm" variant="ghost" onClick={() => setSt(a, "open")}>Открыть снова</Button>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Card className="mt-8">
        <CardHeader title="Методы обнаружения" />
        <div className="grid gap-4 p-5 text-xs text-stone-600 md:grid-cols-3">
          <p><b className="text-stone-900">Расход выше/ниже номинала.</b> Медиана показаний расходомера во время полива сравнивается с номинальной подачей поля (порог +20 % / −30 %).</p>
          <p><b className="text-stone-900">Расход вне полива.</b> Устойчивый расход, когда сеанс полива не активен, — незакрытая задвижка, утечка или несанкционированный отбор.</p>
          <p><b className="text-stone-900">Нестабильность и баланс.</b> Коэффициент вариации расхода &gt; 25 %; падение уровня без водоотбора; слабая реакция влажности почвы на поданный объём.</p>
        </div>
      </Card>
    </>
  );
}

export default function WaterLossPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <WaterLossInner />
    </Suspense>
  );
}
