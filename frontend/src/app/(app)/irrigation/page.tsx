"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpen, Droplets } from "lucide-react";
import RecommendationCard from "@/components/Recommendation";
import { Button, Card, CardHeader, Empty, ErrorBox, PageHeader, Spinner, Stat, Tabs } from "@/components/ui";
import { Field, Recommendation } from "@/lib/api";
import { nf } from "@/lib/format";
import { useApi } from "@/lib/hooks";

type Row = { field: Field; recommendation: Recommendation };

function IrrigationInner() {
  const params = useSearchParams();
  const focus = params.get("field");
  const { data, error, loading, reload } = useApi<Row[]>("/recommendations", { refreshMs: 60000 });
  const [filter, setFilter] = useState<"all" | "need">("all");

  if (loading && !data) return <Spinner label="Рассчитываем рекомендации…" />;
  if (error && !data) return <ErrorBox error={error} onRetry={() => reload()} />;
  if (!data?.length) return <Empty title="Нет полей" text="Добавьте поле, чтобы получать рекомендации по поливу." action={<Button href="/fields/new">Добавить поле</Button>} />;

  const order = { high: 0, medium: 1, low: 2, none: 3 } as const;
  const rows = [...data]
    .filter((r) => filter === "all" || r.recommendation.should_irrigate)
    .sort((a, b) => (focus && String(a.field.id) === focus ? -1 : focus && String(b.field.id) === focus ? 1 : order[a.recommendation.urgency] - order[b.recommendation.urgency]));
  const need = data.filter((r) => r.recommendation.should_irrigate);
  const vol = need.reduce((s, r) => s + r.recommendation.volume_m3, 0);
  const sav = data.reduce((s, r) => s + (r.recommendation.details.savings?.savings_m3 ?? 0), 0);

  return (
    <>
      <PageHeader title="Умный полив" subtitle="Рекомендации движка FAO-56 по всем полям. Каждую можно раскрыть и проверить расчёт." actions={<Tabs value={filter} onChange={setFilter} items={[{ value: "all", label: "Все поля" }, { value: "need", label: "Требуют полива" }]} />} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Требуют полива" value={need.length} unit={`из ${data.length}`} tone={need.length ? "amber" : "green"} icon={<Droplets className="h-4 w-4" />} />
        <Stat label="Объём к подаче" value={nf(vol)} unit="м³" hint="брутто, с учётом КПД полива" />
        <Stat label="Срочных" value={need.filter((r) => r.recommendation.urgency === "high").length} tone="red" />
        <Stat label="Оценка экономии за 7 дн." value={nf(sav)} unit="м³" tone="green" hint="против вашей текущей практики" />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        {rows.map((r) => (
          <RecommendationCard key={r.field.id} rec={r.recommendation} fieldName={r.field.name} onChanged={() => reload(true)} />
        ))}
      </div>
      <Card className="mt-8">
        <CardHeader title="Как работает движок" icon={<BookOpen className="h-4 w-4" />} />
        <div className="grid gap-4 p-5 text-sm text-stone-600 md:grid-cols-2 lg:grid-cols-4">
          <p><b className="text-stone-900">1. Водопотребление.</b> ETc = Kc × ET0. ET0 — из Open-Meteo (Penman-Monteith) или по Харгривсу; Kc — по стадии роста (FAO-56, табл. 12).</p>
          <p><b className="text-stone-900">2. Запас влаги.</b> TAW = 1000·(θFC − θWP)·Zr, допустимое истощение RAW = p·TAW (FAO-56, табл. 19, 22).</p>
          <p><b className="text-stone-900">3. Дефицит.</b> По датчику влажности Dr = 1000·(θFC − θ)·Zr, иначе — по водному балансу за прошедшие дни.</p>
          <p><b className="text-stone-900">4. Решение.</b> Полив, если Dr ≥ RAW (сейчас или в ближайшие 24 ч). Дождь в прогнозе может отложить полив. Норма = Dr / КПД.</p>
        </div>
      </Card>
    </>
  );
}

export default function IrrigationPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <IrrigationInner />
    </Suspense>
  );
}
