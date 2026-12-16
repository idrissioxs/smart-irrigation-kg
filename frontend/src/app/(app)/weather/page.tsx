"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CloudRain, Droplet, Sun, Thermometer, Wind } from "lucide-react";
import { WeatherChart } from "@/components/charts";
import { Badge, Button, Card, CardHeader, ErrorBox, PageHeader, ProvBadge, Select, Spinner, Stat } from "@/components/ui";
import { Field, Weather } from "@/lib/api";
import { dt, nf, weekday } from "@/lib/format";
import { useApi } from "@/lib/hooks";

function WeatherInner() {
  const params = useSearchParams();
  const fields = useApi<Field[]>("/fields");
  const [fieldId, setFieldId] = useState(params.get("field") ?? "");
  const fid = fieldId || (fields.data?.[0] ? String(fields.data[0].id) : "");
  const { data: w, error, loading, reload } = useApi<Weather>(fields.data ? `/weather${fid ? `?field_id=${fid}` : ""}` : null, { refreshMs: 10 * 60000 });

  const forecast = w?.daily.filter((d) => d.is_forecast) ?? [];
  const past = w?.daily.filter((d) => !d.is_forecast) ?? [];
  const rain7 = forecast.reduce((s, d) => s + (d.precip_mm ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Погода"
        subtitle={w ? `${w.is_demo ? "Демо-данные (синтетические)" : "Open-Meteo — модельный прогноз, без API-ключа"} · обновлено ${dt(w.fetched_at)}${w.cached ? " (кэш)" : ""}` : "Прогноз для ваших полей"}
        actions={
          <>
            <Select aria-label="Поле" value={fid} onChange={(e) => setFieldId(e.target.value)} className="w-56">
              {!fields.data?.length && <option value="">Бишкек</option>}
              {fields.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
            <Button variant="outline" href="/settings">Источник данных</Button>
          </>
        }
      />
      {loading && !w ? <Spinner /> : error && !w ? <ErrorBox error={error} onRetry={() => reload()} /> : w && (
        <>
          {w.notes.map((n) => (
            <div key={n} className={`mb-4 rounded-2xl px-4 py-3 text-sm ${w.is_demo ? "border border-violet-200 bg-violet-50 text-violet-900" : "border border-stone-200 bg-white text-stone-600"}`}>{n}</div>
          ))}
          {w.stale && <div className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Сервис погоды недоступен — показаны последние сохранённые реальные данные.</div>}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="Температура" value={`${nf(w.current.temperature, 1)}°`} icon={<Thermometer className="h-4 w-4" />} hint={<ProvBadge p={w.is_demo ? "demo" : "forecast"} />} />
            <Stat label="Влажность воздуха" value={nf(w.current.humidity, 0)} unit="%" icon={<Droplet className="h-4 w-4" />} />
            <Stat label="Ветер" value={nf(w.current.wind_speed, 1)} unit="м/с" icon={<Wind className="h-4 w-4" />} />
            <Stat label="Осадки (7 дн.)" value={nf(rain7, 1)} unit="мм" icon={<CloudRain className="h-4 w-4" />} />
            <Stat label="ET0 сегодня" value={nf(forecast[0]?.et0_mm, 1)} unit="мм" icon={<Sun className="h-4 w-4" />} hint={forecast[0]?.et0_method} />
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {forecast.map((d, i) => (
              <Card key={d.date} className={`p-4 text-center ${i === 0 ? "border-brand-300 bg-brand-50/40" : ""}`}>
                <p className="text-xs font-medium text-stone-500">{i === 0 ? "Сегодня" : weekday(d.date)}</p>
                <p className="mt-2 text-xl font-semibold tabular">{nf(d.tmax, 0)}°<span className="ml-1 text-sm font-normal text-stone-400">{nf(d.tmin, 0)}°</span></p>
                <p className={`mt-2 text-xs ${d.precip_mm >= 1 ? "font-medium text-sky-700" : "text-stone-400"}`}>{d.precip_mm >= 1 ? <CloudRain className="mx-auto mb-0.5 h-4 w-4" /> : null}{nf(d.precip_mm, 1)} мм</p>
                <p className="mt-1 text-[11px] text-stone-500">ветер до {nf(d.wind_max, 0)} м/с</p>
                <p className="text-[11px] text-stone-500">ET0 {nf(d.et0_mm, 1)} мм</p>
              </Card>
            ))}
          </div>
          <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader title="Температура, осадки и ET0" subtitle="Прошлые 7 дней и прогноз на 7 дней" />
              <div className="p-4">
                <WeatherChart data={[...past, ...forecast].map((d) => ({ label: `${d.date.slice(8, 10)}.${d.date.slice(5, 7)}`, tmax: d.tmax, tmin: d.tmin, precip: d.precip_mm, et0: d.et0_mm }))} />
              </div>
            </Card>
            <Card>
              <CardHeader title="Ближайшие часы" subtitle="Используется для выбора времени полива" />
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-white text-left text-stone-500"><tr><th className="px-4 py-2 font-medium">Время</th><th className="px-2 py-2 font-medium">T, °C</th><th className="px-2 py-2 font-medium">Влажн.</th><th className="px-2 py-2 font-medium">Ветер</th><th className="px-2 py-2 font-medium">Осадки</th></tr></thead>
                  <tbody>
                    {w.hourly.slice(0, 24).map((h) => {
                      const hr = Number(h.time.slice(11, 13));
                      const good = [5, 6, 7, 8, 19, 20, 21].includes(hr);
                      return (
                        <tr key={h.time} className="border-t border-stone-100">
                          <td className="px-4 py-1.5 tabular">{h.time.slice(8, 10)}.{h.time.slice(5, 7)} {h.time.slice(11, 16)} {good && <Badge className="ml-1 bg-brand-50 text-brand-700">окно полива</Badge>}</td>
                          <td className="px-2 py-1.5 tabular">{nf(h.temperature, 1)}</td>
                          <td className="px-2 py-1.5 tabular">{nf(h.humidity, 0)}%</td>
                          <td className="px-2 py-1.5 tabular">{nf(h.wind_speed, 1)}</td>
                          <td className="px-2 py-1.5 tabular">{nf(h.precipitation, 1)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
          <p className="mt-4 text-xs text-stone-400">Координаты: {w.latitude.toFixed(3)}, {w.longitude.toFixed(3)} · часовой пояс {w.timezone}. Weather data by Open-Meteo.com (CC BY 4.0).</p>
        </>
      )}
    </>
  );
}

export default function WeatherPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <WeatherInner />
    </Suspense>
  );
}
