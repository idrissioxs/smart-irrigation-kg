"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Activity, ArrowLeft, Droplets, Gauge, Pencil, Plus, ShieldAlert, Thermometer, Trash2, Waves } from "lucide-react";
import FieldForm from "@/components/FieldForm";
import FieldMap from "@/components/FieldMap";
import RecommendationCard from "@/components/Recommendation";
import SimulatorPanel from "@/components/SimulatorPanel";
import { ReadingsChart } from "@/components/charts";
import { Badge, Button, Card, CardHeader, ErrorBox, Input, Label, Modal, PageHeader, ProvBadge, Spinner, Tabs, Textarea } from "@/components/ui";
import { Anomaly, api, ApiError, Field, Irrigation, Reading, Recommendation } from "@/lib/api";
import { ago, confidenceLabel, dt, nf } from "@/lib/format";
import { useApi, useReference, useToast } from "@/lib/hooks";

interface Overview {
  field: Field;
  latest: Record<string, { value: number; ts: string; is_simulated: boolean; unit: string; sensor_id: number }>;
  recommendation: Recommendation;
  active_irrigation: Irrigation | null;
  sensor_count: number;
  has_simulated: boolean;
}

const SENSOR_META: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  soil_moisture: { label: "Влажность почвы", icon: Droplets, color: "#26794b" },
  temperature: { label: "Температура", icon: Thermometer, color: "#ea580c" },
  water_flow: { label: "Расход воды", icon: Waves, color: "#0284c7" },
  water_level: { label: "Уровень воды", icon: Gauge, color: "#6366f1" },
};

export default function FieldDetails() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { cropName, soilName, methodName } = useReference();
  const ov = useApi<Overview>(`/fields/${id}/overview`, { refreshMs: 20000 });
  const irr = useApi<Irrigation[]>(`/fields/${id}/irrigations`);
  const anomalies = useApi<Anomaly[]>(`/anomalies?field_id=${id}`);
  const [chartType, setChartType] = useState<string>("soil_moisture");
  const [hours, setHours] = useState<"24" | "48" | "168">("48");
  const sensorId = ov.data?.latest[chartType]?.sensor_id;
  const readings = useApi<Reading[]>(sensorId ? `/sensors/${sensorId}/readings?hours=${hours}` : null, { refreshMs: 20000 });
  const [edit, setEdit] = useState(false);
  const [addIrr, setAddIrr] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  const reloadAll = () => {
    ov.reload(true);
    irr.reload(true);
    anomalies.reload(true);
    readings.reload(true);
  };

  if (ov.loading && !ov.data) return <Spinner />;
  if (ov.error && !ov.data) return <ErrorBox error={ov.error} onRetry={() => ov.reload()} />;
  if (!ov.data) return null;
  const { field: f, latest, recommendation: rec, active_irrigation } = ov.data;
  const ws = rec.details.water_status;
  const types = Object.keys(latest);

  return (
    <>
      <Link href="/fields" className="mb-3 inline-flex items-center gap-1 text-sm text-stone-500 hover:text-stone-800"><ArrowLeft className="h-4 w-4" />Мои поля</Link>
      <PageHeader
        title={f.name}
        subtitle={`${cropName(f.crop)} · ${f.area_ha} га · ${soilName(f.soil_type)} · ${methodName(f.irrigation_method)}${rec.details.stage_ru ? ` · стадия: ${rec.details.stage_ru}${rec.details.days_after_planting ? ` (день ${rec.details.days_after_planting})` : ""}` : ""}`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setEdit(true)}><Pencil className="h-3.5 w-3.5" />Изменить</Button>
            <Button variant="outline" size="sm" href={`/weather?field=${f.id}`}>Погода</Button>
            <Button variant="outline" size="sm" href={`/assistant?field=${f.id}`}>Спросить AI</Button>
          </>
        }
      />

      {active_irrigation && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          <span className="live-dot h-2 w-2 rounded-full bg-sky-500" />
          Идёт полив с {dt(active_irrigation.started_at)} · подано {nf(active_irrigation.volume_m3 ?? 0)} м³
          {active_irrigation.planned_volume_m3 ? ` из ${nf(active_irrigation.planned_volume_m3)} м³` : ""}
          <Button size="sm" variant="outline" className="ml-auto" onClick={async () => {
            try { await api(`/fields/${f.id}/irrigations/stop`, { method: "POST" }); toast("Полив остановлен"); reloadAll(); }
            catch (e) { toast(e instanceof ApiError ? e.message : "Ошибка", "err"); }
          }}>Остановить</Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(["soil_moisture", "temperature", "water_flow", "water_level"] as const).map((t) => {
          const m = SENSOR_META[t];
          const l = latest[t];
          const Icon = m.icon;
          return (
            <button key={t} onClick={() => l && setChartType(t)} disabled={!l} className={`rounded-2xl border bg-white p-4 text-left transition ${chartType === t ? "border-brand-400 ring-2 ring-brand-500/15" : "border-stone-200"} disabled:opacity-60`}>
              <p className="flex items-center justify-between text-xs text-stone-500"><span className="flex items-center gap-1.5"><Icon className="h-3.5 w-3.5" />{m.label}</span>{l?.is_simulated && <ProvBadge p="simulated" />}{l && !l.is_simulated && <ProvBadge p="measured" />}</p>
              <p className="mt-2 text-2xl font-semibold tabular">{l ? nf(l.value, 1) : "—"}<span className="ml-1 text-sm font-normal text-stone-500">{l?.unit}</span></p>
              <p className="mt-0.5 text-[11px] text-stone-400">{l ? ago(l.ts) : "нет датчика"}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <RecommendationCard rec={rec} onChanged={reloadAll} />
          <Card>
            <CardHeader title={`График: ${SENSOR_META[chartType]?.label ?? ""}`} subtitle={latest[chartType]?.is_simulated ? "Данные симулятора" : "Показания датчика"} icon={<Activity className="h-4 w-4" />}
              action={<Tabs value={hours} onChange={setHours} items={[{ value: "24", label: "24 ч" }, { value: "48", label: "48 ч" }, { value: "168", label: "7 дн" }]} />} />
            <div className="p-4">
              {!types.length ? <p className="py-10 text-center text-sm text-stone-500">У поля нет датчиков. <Link className="text-brand-700 underline" href="/sensors">Добавить датчик</Link></p> :
                readings.data && readings.data.length ? (
                  <ReadingsChart data={readings.data} unit={latest[chartType]?.unit ?? ""} color={SENSOR_META[chartType].color}
                    refLines={chartType === "soil_moisture" && ws ? [
                      { y: ws.theta_fc_pct, label: "Полевая влагоёмкость", color: "#26794b" },
                      { y: ws.theta_threshold_pct, label: "Порог полива", color: "#d97706" },
                      { y: ws.theta_wp_pct, label: "Точка завядания", color: "#dc2626" },
                    ] : chartType === "water_flow" ? [{ y: f.flow_rate_m3h, label: "Номинал", color: "#0284c7" }] : []} />
                ) : <p className="py-10 text-center text-sm text-stone-500">Нет показаний за период.</p>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Журнал поливов" subtitle="Источник объёма: счётчик, ручной ввод или оценка" action={<Button size="sm" variant="secondary" onClick={() => setAddIrr(true)}><Plus className="h-3.5 w-3.5" />Добавить</Button>} />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-stone-500"><tr><th className="px-5 py-2 font-medium">Начало</th><th className="px-3 py-2 font-medium">Окончание</th><th className="px-3 py-2 text-right font-medium">Объём, м³</th><th className="px-3 py-2 font-medium">Источник</th><th /></tr></thead>
                <tbody>
                  {(irr.data ?? []).slice(0, 12).map((e) => (
                    <tr key={e.id} className="border-t border-stone-100">
                      <td className="px-5 py-2 tabular">{dt(e.started_at)}</td>
                      <td className="px-3 py-2 tabular">{e.ended_at ? dt(e.ended_at) : <Badge className="bg-sky-100 text-sky-800">идёт</Badge>}</td>
                      <td className="px-3 py-2 text-right tabular">{nf(e.volume_m3, 1)}</td>
                      <td className="px-3 py-2 text-xs text-stone-500">{{ flow_meter: "счётчик", manual: "вручную", estimated: "оценка" }[e.volume_source] ?? e.volume_source}</td>
                      <td className="px-3 py-2 text-right">
                        <button aria-label="Удалить запись" className="rounded p-1 text-stone-400 hover:bg-red-50 hover:text-red-600" onClick={async () => {
                          if (!confirm("Удалить запись о поливе?")) return;
                          await api(`/fields/${f.id}/irrigations/${e.id}`, { method: "DELETE" }).catch(() => {});
                          irr.reload(true);
                        }}><Trash2 className="h-3.5 w-3.5" /></button>
                      </td>
                    </tr>
                  ))}
                  {!irr.data?.length && <tr><td colSpan={5} className="px-5 py-6 text-center text-stone-500">Записей нет</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          {ov.data.has_simulated && <SimulatorPanel fieldId={f.id} irrigating={!!active_irrigation} moisture={latest.soil_moisture?.value} onChanged={reloadAll} />}
          <Card>
            <CardHeader title="Предупреждения о потерях" icon={<ShieldAlert className="h-4 w-4" />} action={<Button size="sm" variant="ghost" href="/water-loss">Все</Button>} />
            <div className="divide-y divide-stone-100">
              {(anomalies.data ?? []).filter((a) => a.status === "open" || a.status === "acknowledged").slice(0, 4).map((a) => (
                <Link key={a.id} href={`/water-loss?anomaly=${a.id}`} className="block px-5 py-3 text-sm hover:bg-stone-50">
                  <p className="font-medium">{a.title}</p>
                  <p className="text-xs text-stone-500">уверенность {confidenceLabel(a.confidence)} ({Math.round(a.confidence * 100)}%) · {dt(a.detected_at)}</p>
                </Link>
              ))}
              {!anomalies.data?.filter((a) => a.status === "open" || a.status === "acknowledged").length && <p className="px-5 py-4 text-sm text-stone-500">Открытых предупреждений нет.</p>}
            </div>
          </Card>
          <Card className="overflow-hidden">
            <FieldMap height={240} points={[{ id: f.id, lat: f.latitude, lon: f.longitude, label: f.name }]} />
            <div className="space-y-1 p-4 text-xs text-stone-500">
              <p>Координаты: {f.latitude}, {f.longitude} {f.region && `· ${f.region} обл.`}</p>
              <p>Подача: {f.flow_rate_m3h} м³/ч · текущая практика: каждые {f.baseline_interval_days} дн. по {f.baseline_depth_mm} мм</p>
              {f.notes && <p className="pt-1 text-stone-600">{f.notes}</p>}
            </div>
          </Card>
          <Button variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => setConfirmDel(true)}><Trash2 className="h-4 w-4" />Удалить поле</Button>
        </div>
      </div>

      <Modal open={edit} onClose={() => setEdit(false)} title="Изменить поле" wide>
        <FieldForm initial={f} onSaved={async () => { setEdit(false); toast("Сохранено"); await api(`/fields/${f.id}/recommendation`, { method: "POST" }).catch(() => {}); reloadAll(); }} />
      </Modal>
      <Modal open={addIrr} onClose={() => setAddIrr(false)} title="Добавить запись о поливе">
        <AddIrrigation fieldId={f.id} onDone={() => { setAddIrr(false); reloadAll(); }} />
      </Modal>
      <Modal open={confirmDel} onClose={() => setConfirmDel(false)} title="Удалить поле?">
        <p className="text-sm text-stone-600">Будут удалены поле «{f.name}», его датчики, показания, журнал поливов и рекомендации. Действие необратимо.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmDel(false)}>Отмена</Button>
          <Button variant="danger" onClick={async () => { await api(`/fields/${f.id}`, { method: "DELETE" }); toast("Поле удалено"); router.push("/fields"); }}>Удалить</Button>
        </div>
      </Modal>
    </>
  );
}

function AddIrrigation({ fieldId, onDone }: { fieldId: number; onDone: () => void }) {
  const toast = useToast();
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [s, setS] = useState({ started_at: now, ended_at: "", volume_m3: "", notes: "" });
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      setErr(null);
      try {
        await api(`/fields/${fieldId}/irrigations`, { method: "POST", json: {
          started_at: new Date(s.started_at).toISOString(), ended_at: s.ended_at ? new Date(s.ended_at).toISOString() : null,
          volume_m3: s.volume_m3 ? Number(s.volume_m3) : null, notes: s.notes || null } });
        toast("Полив записан");
        onDone();
      } catch (e) { setErr(e instanceof ApiError ? e.message : "Ошибка"); }
    }}>
      <div className="grid grid-cols-2 gap-3">
        <label><Label>Начало</Label><Input type="datetime-local" required value={s.started_at} onChange={(e) => setS({ ...s, started_at: e.target.value })} /></label>
        <label><Label hint="пусто = идёт сейчас">Окончание</Label><Input type="datetime-local" value={s.ended_at} onChange={(e) => setS({ ...s, ended_at: e.target.value })} /></label>
      </div>
      <label className="block"><Label>Объём, м³</Label><Input type="number" min="0" step="0.1" value={s.volume_m3} onChange={(e) => setS({ ...s, volume_m3: e.target.value })} /></label>
      <label className="block"><Label>Заметка</Label><Textarea value={s.notes} onChange={(e) => setS({ ...s, notes: e.target.value })} /></label>
      {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      <Button type="submit" className="w-full">Сохранить</Button>
    </form>
  );
}
