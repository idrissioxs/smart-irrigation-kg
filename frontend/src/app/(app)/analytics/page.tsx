"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { UsageBars } from "@/components/charts";
import { Button, Card, CardHeader, ErrorBox, PageHeader, Select, Spinner, Stat, Tabs } from "@/components/ui";
import { Field, UsageReport } from "@/lib/api";
import { nf } from "@/lib/format";
import { useApi } from "@/lib/hooks";

export default function AnalyticsPage() {
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const [fieldId, setFieldId] = useState("");
  const fields = useApi<Field[]>("/fields");
  const { data, error, loading, reload } = useApi<UsageReport>(`/analytics/usage?days=${days}${fieldId ? `&field_id=${fieldId}` : ""}`);

  const exportCsv = () => {
    if (!data) return;
    const head = ["Поле", "Культура", "Площадь, га", "Поливов", "Факт, м³", "По счётчику, м³", "Вручную, м³", "База (оценка), м³", "м³/га"];
    const rows = data.fields.map((f) => [f.name, f.crop, f.area_ha, f.events, f.applied_m3, f.metered_m3, f.manual_m3, f.baseline_m3, f.per_ha_m3]);
    const csv = "﻿" + [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `water-usage-${days}d.csv`;
    a.click();
  };

  return (
    <>
      <PageHeader
        title="Аналитика использования воды"
        subtitle="Фактический расход по журналу поливов и счётчикам в сравнении с вашей текущей практикой"
        actions={
          <>
            <Select aria-label="Поле" value={fieldId} onChange={(e) => setFieldId(e.target.value)} className="w-52">
              <option value="">Все поля</option>
              {fields.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
            <Tabs value={days} onChange={setDays} items={[{ value: "7", label: "7 дн" }, { value: "30", label: "30 дн" }, { value: "90", label: "90 дн" }]} />
            <Button variant="outline" size="md" onClick={exportCsv} disabled={!data}><Download className="h-4 w-4" />CSV</Button>
          </>
        }
      />
      {loading && !data ? <Spinner /> : error && !data ? <ErrorBox error={error} onRetry={() => reload()} /> : data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Подано воды" value={nf(data.totals.applied_m3)} unit="м³" hint={`${data.totals.events} поливов`} tone="green" />
            <Stat label="На гектар" value={nf(data.totals.per_ha_m3)} unit="м³/га" hint={`${nf(data.totals.area_ha, 1)} га`} />
            <Stat label="База (текущая практика)" value={nf(data.totals.baseline_m3)} unit="м³" hint={data.totals.difference_pct !== null ? `разница ${data.totals.difference_pct > 0 ? "−" : "+"}${nf(Math.abs(data.totals.difference_pct), 1)}% · оценка` : "оценка"} />
            <Stat label="Возможные потери" value={nf(data.totals.possible_loss_m3)} unit="м³" hint={`${data.totals.anomalies} предупреждений, не подтверждены`} tone={data.totals.anomalies ? "red" : "default"} />
          </div>
          <Card className="mt-6">
            <CardHeader title="Расход по дням" subtitle="м³, сумма по полям" />
            <div className="p-4"><UsageBars data={data.series} keys={data.field_names.filter((n) => data.series.some((r) => n in r))} height={300} /></div>
          </Card>
          <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_1fr]">
            <Card>
              <CardHeader title="По полям" />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-stone-500"><tr>
                    <th className="px-5 py-2 font-medium">Поле</th><th className="px-3 py-2 text-right font-medium">Поливов</th><th className="px-3 py-2 text-right font-medium">Факт, м³</th>
                    <th className="px-3 py-2 text-right font-medium">из них счётчик</th><th className="px-3 py-2 text-right font-medium">м³/га</th><th className="px-3 py-2 text-right font-medium">vs база</th>
                  </tr></thead>
                  <tbody>
                    {data.fields.map((f) => (
                      <tr key={f.field_id} className="border-t border-stone-100">
                        <td className="px-5 py-2.5"><p className="font-medium">{f.name}</p><p className="text-xs text-stone-500">{f.crop} · {f.method}</p></td>
                        <td className="px-3 py-2.5 text-right tabular">{f.events}</td>
                        <td className="px-3 py-2.5 text-right tabular">{nf(f.applied_m3)}</td>
                        <td className="px-3 py-2.5 text-right tabular text-stone-500">{nf(f.metered_m3)}</td>
                        <td className="px-3 py-2.5 text-right tabular">{nf(f.per_ha_m3)}</td>
                        <td className={`px-3 py-2.5 text-right tabular ${f.vs_baseline_pct !== null && f.vs_baseline_pct > 0 ? "text-brand-700" : "text-amber-700"}`}>{f.vs_baseline_pct !== null ? `${f.vs_baseline_pct > 0 ? "−" : "+"}${nf(Math.abs(f.vs_baseline_pct), 0)}%` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card>
              <CardHeader title="Факт против базового сценария" subtitle="База — оценка по указанной вами практике" />
              <div className="p-4">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={data.fields.map((f) => ({ name: f.name.split(" — ")[0], Факт: f.applied_m3, База: f.baseline_m3 }))} margin={{ left: 0, right: 8, top: 8 }}>
                    <CartesianGrid stroke="#f0efed" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#78716c" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#78716c" }} width={56} />
                    <Tooltip formatter={(v) => `${Number(v).toLocaleString("ru-RU")} м³`} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Факт" fill="#26794b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="База" fill="#d6d3d1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
          <ul className="mt-4 space-y-1 text-xs text-stone-500">{data.notes.map((n) => <li key={n}>• {n}</li>)}</ul>
        </>
      )}
    </>
  );
}
