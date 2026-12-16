"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { Copy, Cpu, Droplets, Gauge, KeyRound, Plus, Thermometer, Trash2, Waves } from "lucide-react";
import SimulatorPanel from "@/components/SimulatorPanel";
import { ReadingsChart } from "@/components/charts";
import { Badge, Button, Card, CardHeader, Empty, ErrorBox, Input, Label, Modal, PageHeader, ProvBadge, Select, Spinner, Toggle } from "@/components/ui";
import { api, ApiError, Field, Reading, Sensor } from "@/lib/api";
import { ago, nf, SENSOR_ICON_COLOR } from "@/lib/format";
import { useApi, useToast } from "@/lib/hooks";

const ICONS: Record<string, React.ElementType> = { soil_moisture: Droplets, temperature: Thermometer, water_flow: Waves, water_level: Gauge };

function SensorsInner() {
  const params = useSearchParams();
  const toast = useToast();
  const sensors = useApi<Sensor[]>("/sensors", { refreshMs: 15000 });
  const fields = useApi<Field[]>("/fields");
  const [fieldId, setFieldId] = useState<string>(params.get("field") ?? "all");
  const [selected, setSelected] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [key, setKey] = useState<{ device_uid: string; api_key: string } | null>(null);

  const list = useMemo(() => (sensors.data ?? []).filter((s) => fieldId === "all" || String(s.field_id) === fieldId), [sensors.data, fieldId]);
  const sel = list.find((s) => s.id === selected) ?? list[0];
  const readings = useApi<Reading[]>(sel ? `/sensors/${sel.id}/readings?hours=24` : null, { refreshMs: 15000 });
  const overview = useApi<{ active_irrigation: unknown }>(fieldId !== "all" ? `/fields/${fieldId}/overview` : null);

  if (sensors.loading && !sensors.data) return <Spinner />;
  if (sensors.error && !sensors.data) return <ErrorBox error={sensors.error} onRetry={() => sensors.reload()} />;

  const online = list.filter((s) => s.online).length;
  const fieldHasSim = fieldId !== "all" && list.some((s) => s.is_simulated);

  return (
    <>
      <PageHeader
        title="Мониторинг датчиков"
        subtitle={`${list.length} датчиков · ${online} на связи · обновление каждые 15 с`}
        actions={
          <>
            <Select aria-label="Поле" value={fieldId} onChange={(e) => { setFieldId(e.target.value); setSelected(null); }} className="w-56">
              <option value="all">Все поля</option>
              {fields.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
            <Button onClick={() => setAdding(true)} disabled={!fields.data?.length}><Plus className="h-4 w-4" />Датчик</Button>
          </>
        }
      />
      {!list.length ? (
        <Empty icon={<Cpu className="h-6 w-6" />} title="Нет датчиков" text="Подключите реальный датчик через API или добавьте симулированный." action={<Button onClick={() => setAdding(true)}>Добавить датчик</Button>} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
          <div className="space-y-3">
            {list.map((s) => {
              const Icon = ICONS[s.type];
              return (
                <button key={s.id} onClick={() => setSelected(s.id)} className={clsx("flex w-full items-center gap-3 rounded-2xl border bg-white p-4 text-left transition", sel?.id === s.id ? "border-brand-400 ring-2 ring-brand-500/15" : "border-stone-200 hover:border-stone-300")}>
                  <span className={clsx("rounded-xl p-2", SENSOR_ICON_COLOR[s.type])}><Icon className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{s.name}</p>
                    <p className="truncate text-xs text-stone-500">{s.field_name} · {s.device_uid}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular">{nf(s.last_value, 1)} <span className="text-xs font-normal text-stone-500">{s.unit}</span></p>
                    <p className="flex items-center justify-end gap-1.5 text-[11px] text-stone-400">
                      <span className={clsx("h-1.5 w-1.5 rounded-full", s.online ? "bg-emerald-500" : "bg-stone-300")} />{ago(s.last_seen)}
                    </p>
                  </div>
                  {s.is_simulated ? <ProvBadge p="simulated" /> : <ProvBadge p="measured" />}
                </button>
              );
            })}
          </div>
          <div className="space-y-6">
            {sel && (
              <Card>
                <CardHeader
                  title={sel.name}
                  subtitle={<>{sel.type_name} · {sel.field_name} · обновлено {ago(sel.last_seen)} {sel.sim_state && Object.keys(sel.sim_state).length > 0 && <Badge className="ml-1 bg-red-50 text-red-700">неисправность внесена</Badge>}</>}
                  action={
                    <div className="flex gap-1">
                      {!sel.is_simulated && (
                        <Button size="sm" variant="ghost" title="Новый ключ" onClick={async () => {
                          if (!confirm("Сгенерировать новый ключ? Старый перестанет работать.")) return;
                          setKey(await api(`/sensors/${sel.id}/rotate-key`, { method: "POST" }));
                        }}><KeyRound className="h-3.5 w-3.5" /></Button>
                      )}
                      <Button size="sm" variant="ghost" className="text-red-600" aria-label="Удалить датчик" onClick={async () => {
                        if (!confirm(`Удалить датчик «${sel.name}» и все его показания?`)) return;
                        await api(`/sensors/${sel.id}`, { method: "DELETE" });
                        toast("Датчик удалён");
                        setSelected(null);
                        sensors.reload(true);
                      }}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  }
                />
                <div className="p-4">
                  {readings.data?.length ? <ReadingsChart data={readings.data} unit={sel.unit ?? ""} /> : <p className="py-10 text-center text-sm text-stone-500">Нет показаний за 24 ч.</p>}
                  {sel.is_simulated && <p className="mt-2 text-[11px] text-violet-700">Это симулированный датчик: значения не являются реальными измерениями.</p>}
                </div>
              </Card>
            )}
            {fieldHasSim && <SimulatorPanel fieldId={Number(fieldId)} irrigating={!!overview.data?.active_irrigation} moisture={list.find((s) => s.type === "soil_moisture")?.last_value} onChanged={() => { sensors.reload(true); readings.reload(true); overview.reload(true); }} />}
            {!fieldHasSim && fieldId === "all" && <p className="rounded-xl bg-violet-50 px-4 py-3 text-xs text-violet-900">Выберите поле в фильтре выше, чтобы открыть панель симулятора.</p>}
            <IotDocs />
          </div>
        </div>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="Добавить датчик">
        <AddSensor fields={fields.data ?? []} defaultField={fieldId !== "all" ? fieldId : String(fields.data?.[0]?.id ?? "")} onDone={(k) => { setAdding(false); sensors.reload(true); if (k) setKey(k); }} />
      </Modal>
      <Modal open={!!key} onClose={() => setKey(null)} title="Ключ устройства">
        {key && (
          <div className="space-y-3 text-sm">
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">Ключ показывается один раз. Сохраните его в прошивке устройства. На сервере хранится только хеш.</p>
            <p><b>device_uid:</b> <code className="break-all">{key.device_uid}</code></p>
            <p><b>X-Device-Key:</b> <code className="break-all">{key.api_key}</code></p>
            <Button variant="outline" size="sm" onClick={() => { navigator.clipboard.writeText(key.api_key); toast("Скопировано"); }}><Copy className="h-3.5 w-3.5" />Копировать ключ</Button>
          </div>
        )}
      </Modal>
    </>
  );
}

function AddSensor({ fields, defaultField, onDone }: { fields: Field[]; defaultField: string; onDone: (k?: { device_uid: string; api_key: string }) => void }) {
  const [s, setS] = useState({ field: defaultField, type: "soil_moisture", name: "", is_simulated: false });
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      try {
        const r = await api<{ device_uid: string; api_key: string }>(`/fields/${s.field}/sensors`, { method: "POST", json: { type: s.type, name: s.name, is_simulated: s.is_simulated } });
        onDone(s.is_simulated ? undefined : r);
      } catch (e) { setErr(e instanceof ApiError ? e.message : "Ошибка"); }
    }}>
      <label className="block"><Label>Поле</Label><Select value={s.field} onChange={(e) => setS({ ...s, field: e.target.value })}>{fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></label>
      <label className="block"><Label>Тип</Label>
        <Select value={s.type} onChange={(e) => setS({ ...s, type: e.target.value })}>
          <option value="soil_moisture">Влажность почвы (%)</option><option value="temperature">Температура (°C)</option>
          <option value="water_flow">Расход воды (м³/ч)</option><option value="water_level">Уровень воды (см)</option>
        </Select>
      </label>
      <label className="block"><Label>Название</Label><Input required value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} placeholder="Например: ESP32 + ёмкостный датчик, 30 см" /></label>
      <Toggle checked={s.is_simulated} onChange={(v) => setS({ ...s, is_simulated: v })} label="Симулированный датчик" desc="Данные генерирует сервер. Для реального устройства оставьте выключенным — вы получите ключ API." />
      {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      <Button type="submit" className="w-full">Добавить</Button>
    </form>
  );
}

function IotDocs() {
  return (
    <Card>
      <CardHeader title="Подключение реального датчика" icon={<Cpu className="h-4 w-4" />} subtitle="ESP32 / Arduino / LoRaWAN-шлюз → HTTPS" />
      <div className="space-y-2 p-5 text-xs text-stone-600">
        <p>Отправляйте показания POST-запросом. Ключ устройства выдаётся при создании датчика.</p>
        <pre className="overflow-x-auto rounded-xl bg-stone-900 p-3 text-[11px] leading-relaxed text-stone-100">{`POST /api/iot/readings
X-Device-Key: sk_dev_...
Content-Type: application/json

{"device_uid": "DEV-SOIL-1a2b3c4d",
 "readings": [{"value": 23.4, "ts": "2026-07-01T05:00:00Z"}]}`}</pre>
        <p>Диапазоны проверяются: влажность 0–60 %, температура −40…60 °C, расход 0–2000 м³/ч, уровень 0–1000 см. До 500 показаний за запрос. Полная документация — <a className="text-brand-700 underline" href="/api/docs" target="_blank" rel="noreferrer">Swagger /docs</a> на сервере API.</p>
      </div>
    </Card>
  );
}

export default function SensorsPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <SensorsInner />
    </Suspense>
  );
}
