"use client";

import clsx from "clsx";
import { useState } from "react";
import { CalendarClock, ChevronDown, Clock, Droplets, Info, Leaf, Play, RefreshCw, Sigma, TrendingDown } from "lucide-react";
import { api, ApiError, Recommendation } from "@/lib/api";
import { DECISION, dt, localWall, nf, URGENCY } from "@/lib/format";
import { useToast } from "@/lib/hooks";
import { Badge, Button, Card, Meter, ProvBadge } from "./ui";

export function UrgencyBadge({ u }: { u: string }) {
  const v = URGENCY[u] ?? URGENCY.none;
  return (
    <Badge className={clsx("ring-1", v.cls)}>
      <span className={clsx("h-1.5 w-1.5 rounded-full", v.dot)} /> {v.label}
    </Badge>
  );
}

export function WaterGauge({ rec }: { rec: Recommendation }) {
  const ws = rec.details.water_status;
  if (!ws) return null;
  const avail = Math.max(0, ws.taw_mm - ws.depletion_mm);
  const threshold = ws.taw_mm - ws.raw_mm;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-xs">
        <span className="text-stone-500">Запас доступной влаги в корневой зоне</span>
        <span className="font-medium tabular">
          {nf(avail, 0)} / {nf(ws.taw_mm, 0)} мм
        </span>
      </div>
      <Meter value={avail} max={ws.taw_mm} threshold={threshold} />
      <div className="mt-1.5 flex justify-between text-[11px] text-stone-400">
        <span>точка завядания</span>
        <span>порог полива (RAW)</span>
        <span>полевая влагоёмкость</span>
      </div>
    </div>
  );
}

export function Explanation({ rec }: { rec: Recommendation }) {
  const d = rec.details;
  return (
    <div className="space-y-5 text-sm">
      <div>
        <h4 className="mb-2 flex items-center gap-2 font-semibold"><Info className="h-4 w-4 text-brand-600" />Исходные данные</h4>
        <div className="overflow-hidden rounded-xl border border-stone-200">
          <table className="w-full text-xs">
            <tbody>
              {d.inputs.map((i) => (
                <tr key={i.key} className="border-b border-stone-100 last:border-0">
                  <td className="px-3 py-2 text-stone-600">{i.label}</td>
                  <td className="px-3 py-2 text-right font-medium tabular">
                    {i.value ?? "—"} {i.unit}
                    {i.source && <span className="block text-[10px] font-normal text-stone-400">{i.source}</span>}
                  </td>
                  <td className="w-24 px-3 py-2 text-right"><ProvBadge p={i.provenance} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {d.steps.length > 0 && (
        <div>
          <h4 className="mb-2 flex items-center gap-2 font-semibold"><Sigma className="h-4 w-4 text-brand-600" />Расчёт по шагам (FAO-56)</h4>
          <ol className="space-y-2">
            {d.steps.map((s, i) => (
              <li key={i} className="rounded-xl bg-stone-50 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-stone-900">{i + 1}. {s.title}</p>
                  <ProvBadge p={s.provenance} />
                </div>
                <p className="mt-1 font-mono text-[11px] text-stone-500">{s.formula}</p>
                <p className="mt-1 text-xs text-stone-800 tabular">{s.result}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div>
        <h4 className="mb-2 font-semibold">Допущения и ограничения</h4>
        <ul className="list-disc space-y-1 pl-5 text-xs text-stone-600">
          {d.assumptions.map((a, i) => <li key={i}>{a}</li>)}
        </ul>
      </div>
      <p className="text-[11px] text-stone-400">Рассчитано {dt(rec.created_at)} · погода: {d.weather_is_demo ? "демо-данные" : d.weather_source}</p>
    </div>
  );
}

export default function RecommendationCard({ rec, fieldName, onChanged, compact }: { rec: Recommendation; fieldName?: string; onChanged?: () => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const d = rec.details;

  const recompute = async () => {
    setBusy("re");
    try {
      await api(`/fields/${rec.field_id}/recommendation`, { method: "POST" });
      toast("Рекомендация пересчитана");
      onChanged?.();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Ошибка", "err");
    } finally {
      setBusy(null);
    }
  };
  const apply = async () => {
    setBusy("apply");
    try {
      await api(`/fields/${rec.field_id}/recommendation/${rec.id}/apply`, { method: "POST" });
      toast(`Полив запущен: ${nf(rec.volume_m3)} м³`);
      onChanged?.();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Ошибка", "err");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className={clsx("flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm", rec.should_irrigate ? "bg-brand-900 text-white" : "bg-brand-50 text-brand-900")}>
        <span className="flex items-center gap-2 font-medium">
          <Droplets className="h-4 w-4" /> {fieldName ? `${fieldName}: ` : ""}{DECISION[d.decision] ?? d.decision}
        </span>
        <div className="flex items-center gap-2">
          {d.weather_is_demo && <Badge className="bg-violet-100 text-violet-800">демо-погода</Badge>}
          <UrgencyBadge u={rec.urgency} />
        </div>
      </div>
      <div className="space-y-4 p-5">
        <p className="text-sm leading-relaxed text-stone-700">{rec.summary}</p>
        {rec.should_irrigate && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric icon={<Droplets className="h-4 w-4" />} label="Объём (брутто)" value={`${nf(rec.volume_m3)} м³`} />
            <Metric icon={<Leaf className="h-4 w-4" />} label="Норма нетто / брутто" value={`${nf(rec.net_depth_mm, 0)} / ${nf(rec.gross_depth_mm, 0)} мм`} />
            <Metric icon={<CalendarClock className="h-4 w-4" />} label="Начало (местное)" value={localWall(d.recommended_start_local)} />
            <Metric icon={<Clock className="h-4 w-4" />} label="Длительность" value={rec.duration_h ? `${nf(rec.duration_h, 1)} ч` : "—"} />
          </div>
        )}
        {d.timing_note && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{d.timing_note}</p>}
        {!compact && <WaterGauge rec={rec} />}
        {!compact && d.savings && (
          <div className="flex items-start gap-3 rounded-xl border border-dashed border-brand-300 bg-brand-50/50 p-3 text-xs">
            <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <div>
              <p className="font-medium text-brand-900">
                Оценка на {d.savings.horizon_days} дней: ~{nf(d.savings.smart_m3)} м³ по потребности против ~{nf(d.savings.baseline_m3)} м³ по текущей практике
                {d.savings.savings_pct !== null && d.savings.savings_m3 > 0 && ` (−${nf(d.savings.savings_pct, 0)} %)`}
              </p>
              <p className="mt-0.5 text-stone-600">{d.savings.baseline_description}. {d.savings.note}</p>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {rec.should_irrigate && !d.irrigation_in_progress && (
            <Button size="sm" onClick={apply} loading={busy === "apply"}>
              <Play className="h-3.5 w-3.5" /> Начать полив
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={recompute} loading={busy === "re"}>
            <RefreshCw className="h-3.5 w-3.5" /> Пересчитать
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open}>
            <ChevronDown className={clsx("h-3.5 w-3.5 transition", open && "rotate-180")} /> Почему так?
          </Button>
        </div>
        {open && (
          <div className="border-t border-stone-100 pt-4">
            <Explanation rec={rec} />
          </div>
        )}
      </div>
    </Card>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-stone-50 p-3">
      <p className="flex items-center gap-1.5 text-[11px] text-stone-500">{icon}{label}</p>
      <p className="mt-1 text-sm font-semibold tabular">{value}</p>
    </div>
  );
}
