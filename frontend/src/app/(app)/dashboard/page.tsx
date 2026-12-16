"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, CloudRain, Droplets, Map as MapIcon, Plus, ShieldAlert, Sprout, Waves } from "lucide-react";
import FieldMap, { URGENCY_COLOR } from "@/components/FieldMap";
import { UrgencyBadge } from "@/components/Recommendation";
import { UsageBars } from "@/components/charts";
import { Button, Card, CardHeader, Empty, ErrorBox, PageHeader, ProvBadge, Spinner, Stat } from "@/components/ui";
import { Field, Recommendation, DailyWeather } from "@/lib/api";
import { ago, DECISION, nf, weekday } from "@/lib/format";
import { useApi, useAuth, useReference } from "@/lib/hooks";

interface Dash {
  fields: { field: Field; recommendation: Recommendation; moisture: { value: number; ts: string; is_simulated: boolean } | null; irrigating: boolean; open_anomalies: number }[];
  totals: { applied_m3: number; baseline_m3: number; difference_m3: number; difference_pct: number | null; area_ha: number; possible_loss_m3: number; anomalies: number };
  series: Record<string, number | string>[];
  unread_notifications: number;
  need_irrigation: number;
  insights: { field_id: number; severity: string; text: string }[];
  weather: { source: string; is_demo: boolean; current: { temperature: number; humidity: number; wind_speed: number }; daily: DailyWeather[]; field_name: string } | null;
}

export default function Dashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const { cropName } = useReference();
  const { data, error, loading, reload } = useApi<Dash>("/dashboard", { refreshMs: 30000 });

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={() => reload()} />;
  if (!data) return null;

  if (!data.fields.length)
    return (
      <>
        <PageHeader title={`Здравствуйте, ${user?.full_name.split(" ")[0]}`} />
        <Empty icon={<Sprout className="h-6 w-6" />} title="Добавьте первое поле" text="Укажите культуру, почву и расположение — система начнёт рассчитывать рекомендации по поливу." action={<Button href="/fields/new"><Plus className="h-4 w-4" />Добавить поле</Button>} />
      </>
    );

  const names = Array.from(new Set(data.series.flatMap((r) => Object.keys(r).filter((k) => k !== "date" && k !== "total"))));

  return (
    <>
      <PageHeader
        title={`Здравствуйте, ${user?.full_name.split(" ")[0]}`}
        subtitle={`${data.fields.length} полей · ${nf(data.totals.area_ha, 1)} га · обновляется каждые 30 с`}
        actions={<><Button variant="outline" href="/assistant">Спросить ассистента</Button><Button href="/irrigation"><Droplets className="h-4 w-4" />План полива</Button></>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Требуют полива" value={data.need_irrigation} unit={`из ${data.fields.length}`} icon={<Droplets className="h-4 w-4" />} tone={data.need_irrigation ? "amber" : "green"} hint="по текущим рекомендациям" />
        <Stat label="Вода за 30 дней" value={nf(data.totals.applied_m3)} unit="м³" icon={<Waves className="h-4 w-4" />} tone="green" hint="по журналу и счётчикам" />
        <Stat label="Против текущей практики" value={data.totals.difference_pct !== null ? `${data.totals.difference_pct > 0 ? "−" : "+"}${nf(Math.abs(data.totals.difference_pct), 0)}%` : "—"} icon={<Sprout className="h-4 w-4" />} tone="green" hint={<span>оценка: база {nf(data.totals.baseline_m3)} м³</span>} />
        <Stat label="Возможные потери" value={nf(data.totals.possible_loss_m3)} unit="м³" icon={<ShieldAlert className="h-4 w-4" />} tone={data.totals.anomalies ? "red" : "default"} hint={`${data.totals.anomalies} предупреждений · не подтверждены`} />
      </div>

      {data.insights.length > 0 && (
        <div className="mt-4 space-y-2">
          {data.insights.map((i, k) => (
            <Link key={k} href={i.text.includes("потерях") ? "/water-loss" : `/fields/${i.field_id}`} className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 hover:bg-amber-100">
              <AlertTriangle className="h-4 w-4 shrink-0" /> <span className="flex-1">{i.text}</span> <ArrowRight className="h-4 w-4" />
            </Link>
          ))}
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader title="Поля и рекомендации" subtitle="Нажмите на поле, чтобы открыть детали" icon={<MapIcon className="h-4 w-4" />} action={<Button size="sm" variant="ghost" href="/fields">Все поля</Button>} />
          <div className="divide-y divide-stone-100">
            {data.fields.map(({ field, recommendation: r, moisture, irrigating, open_anomalies }) => (
              <Link key={field.id} href={`/fields/${field.id}`} className="flex flex-col gap-2 px-5 py-4 hover:bg-stone-50 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-stone-900">
                    {field.name}
                    {irrigating && <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] text-sky-800"><span className="live-dot h-1.5 w-1.5 rounded-full bg-sky-500" />идёт полив</span>}
                    {open_anomalies > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] text-red-700">⚠ {open_anomalies}</span>}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-stone-500">{cropName(field.crop)} · {field.area_ha} га · {r.details.stage_ru ?? "—"}</p>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <div className="text-right">
                    <p className="font-medium tabular">{moisture ? `${nf(moisture.value, 1)} %` : "—"}</p>
                    <p className="flex items-center justify-end gap-1 text-[11px] text-stone-400">{moisture ? <>{ago(moisture.ts)} {moisture.is_simulated && <ProvBadge p="simulated" />}</> : "нет датчика"}</p>
                  </div>
                  <div className="w-40 text-right">
                    <UrgencyBadge u={r.urgency} />
                    <p className="mt-1 text-xs text-stone-600">{r.should_irrigate ? `${nf(r.volume_m3)} м³` : DECISION[r.details.decision]}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </Card>
        <Card className="overflow-hidden">
          <FieldMap height={380} points={data.fields.map(({ field, recommendation }) => ({ id: field.id, lat: field.latitude, lon: field.longitude, label: `${field.name}: ${DECISION[recommendation.details.decision]}`, color: URGENCY_COLOR[recommendation.urgency] }))} onSelect={(p) => router.push(`/fields/${p.id}`)} />
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader title="Расход воды за 14 дней" subtitle="м³ по полям — фактические записи" action={<Button size="sm" variant="ghost" href="/analytics">Аналитика</Button>} />
          <div className="p-4"><UsageBars data={data.series} keys={names} height={240} /></div>
        </Card>
        {data.weather && (
          <Card>
            <CardHeader title="Погода" subtitle={`${data.weather.field_name} · ${data.weather.is_demo ? "демо-данные" : "Open-Meteo"}`} icon={<CloudRain className="h-4 w-4" />} action={<Button size="sm" variant="ghost" href="/weather">Подробнее</Button>} />
            <div className="p-5">
              <div className="flex items-end gap-3">
                <p className="text-4xl font-semibold tabular">{nf(data.weather.current.temperature, 0)}°</p>
                <p className="pb-1 text-sm text-stone-500">влажность {nf(data.weather.current.humidity, 0)} % · ветер {nf(data.weather.current.wind_speed, 1)} м/с</p>
                <span className="mb-1.5 ml-auto"><ProvBadge p={data.weather.is_demo ? "demo" : "forecast"} /></span>
              </div>
              <div className="mt-5 grid grid-cols-5 gap-2 text-center text-xs">
                {data.weather.daily.map((d) => (
                  <div key={d.date} className="rounded-xl bg-stone-50 py-2">
                    <p className="text-stone-500">{weekday(d.date)}</p>
                    <p className="mt-1 font-semibold tabular">{nf(d.tmax, 0)}°</p>
                    <p className="text-stone-400 tabular">{nf(d.tmin, 0)}°</p>
                    <p className={d.precip_mm >= 1 ? "mt-1 text-sky-700" : "mt-1 text-stone-300"}>{nf(d.precip_mm, 1)} мм</p>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
