"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LayoutGrid, Map as MapIcon, Plus, Sprout } from "lucide-react";
import FieldMap from "@/components/FieldMap";
import { Button, Card, Empty, ErrorBox, Input, PageHeader, Spinner, Tabs } from "@/components/ui";
import { Field } from "@/lib/api";
import { useApi, useReference } from "@/lib/hooks";

export default function FieldsPage() {
  const { data, error, loading, reload } = useApi<Field[]>("/fields");
  const { cropName, soilName, methodName } = useReference();
  const [view, setView] = useState<"grid" | "map">("grid");
  const [q, setQ] = useState("");
  const router = useRouter();

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={() => reload()} />;
  const list = (data ?? []).filter((f) => (f.name + cropName(f.crop) + (f.region ?? "")).toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <PageHeader title="Мои поля" subtitle={`${data?.length ?? 0} полей · ${(data ?? []).reduce((s, f) => s + f.area_ha, 0).toFixed(1)} га`} actions={<Button href="/fields/new"><Plus className="h-4 w-4" />Добавить поле</Button>} />
      {!data?.length ? (
        <Empty icon={<Sprout className="h-6 w-6" />} title="Полей пока нет" text="Добавьте поле: культура, почва, площадь и точка на карте." action={<Button href="/fields/new">Добавить поле</Button>} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Input aria-label="Поиск" placeholder="Поиск по названию, культуре, области…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
            <Tabs value={view} onChange={setView} items={[{ value: "grid", label: "Список" }, { value: "map", label: "Карта" }]} />
          </div>
          {view === "map" ? (
            <Card className="overflow-hidden">
              <FieldMap height={560} points={list.map((f) => ({ id: f.id, lat: f.latitude, lon: f.longitude, label: f.name }))} onSelect={(p) => router.push(`/fields/${p.id}`)} />
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((f) => (
                <Link key={f.id} href={`/fields/${f.id}`} className="group">
                  <Card className="h-full p-5 transition group-hover:border-brand-300 group-hover:shadow-md">
                    <div className="flex items-start justify-between">
                      <span className="rounded-xl bg-brand-50 p-2 text-brand-700"><Sprout className="h-5 w-5" /></span>
                      <span className="text-xs text-stone-400">{f.region ?? ""}</span>
                    </div>
                    <h3 className="mt-3 font-semibold text-stone-900">{f.name}</h3>
                    <p className="text-sm text-stone-500">{cropName(f.crop)}</p>
                    <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
                      <div><dt className="text-stone-400">Площадь</dt><dd className="font-medium">{f.area_ha} га</dd></div>
                      <div><dt className="text-stone-400">Почва</dt><dd className="truncate font-medium">{soilName(f.soil_type)}</dd></div>
                      <div><dt className="text-stone-400">Полив</dt><dd className="truncate font-medium">{methodName(f.irrigation_method).split(" ")[0]}</dd></div>
                    </dl>
                  </Card>
                </Link>
              ))}
              {!list.length && <p className="text-sm text-stone-500">Ничего не найдено.</p>}
            </div>
          )}
          <p className="mt-4 flex items-center gap-2 text-xs text-stone-400">{view === "grid" ? <LayoutGrid className="h-3.5 w-3.5" /> : <MapIcon className="h-3.5 w-3.5" />} Карта: © OpenStreetMap contributors</p>
        </>
      )}
    </>
  );
}
