"use client";

import { useState } from "react";
import { api, ApiError, Field } from "@/lib/api";
import { useReference } from "@/lib/hooks";
import FieldMap from "./FieldMap";
import { Button, Input, Label, Select, Textarea } from "./ui";

type FormState = Omit<Field, "id" | "created_at" | "planting_date" | "notes" | "region"> & {
  planting_date: string;
  notes: string;
  region: string;
  with_simulated_sensors?: boolean;
};

const DEFAULTS: FormState = {
  name: "", crop: "potato", soil_type: "loam", area_ha: 5, latitude: 42.87, longitude: 74.59, region: "Чуйская",
  planting_date: "", irrigation_method: "furrow", flow_rate_m3h: 150, baseline_interval_days: 7, baseline_depth_mm: 80,
  notes: "", with_simulated_sensors: true,
};

export default function FieldForm({ initial, onSaved }: { initial?: Field; onSaved: (f: Field) => void }) {
  const { ref } = useReference();
  const [f, setF] = useState<FormState>(
    initial
      ? { ...initial, planting_date: initial.planting_date ?? "", notes: initial.notes ?? "", region: initial.region ?? "" }
      : DEFAULTS,
  );
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }));
  const num = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, (e.target.value === "" ? "" : Number(e.target.value)) as never);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const body = { ...f, planting_date: f.planting_date || null, notes: f.notes || null, region: f.region || null };
    if (initial) delete body.with_simulated_sensors;
    try {
      const saved = await api<Field>(initial ? `/fields/${initial.id}` : "/fields", { method: initial ? "PATCH" : "POST", json: body });
      onSaved(saved);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Ошибка сохранения");
      setBusy(false);
    }
  }

  const crop = ref?.crops.find((c) => c.key === f.crop);
  const soil = ref?.soils.find((s) => s.key === f.soil_type);
  const method = ref?.irrigation_methods.find((m) => m.key === f.irrigation_method);

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <label className="block">
          <Label>Название поля</Label>
          <Input required maxLength={120} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Например: Сокулук — картофель" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <Label>Культура</Label>
            <Select value={f.crop} onChange={(e) => set("crop", e.target.value)}>
              {ref?.crops.map((c) => <option key={c.key} value={c.key}>{c.name_ru}</option>)}
            </Select>
          </label>
          <label className="block">
            <Label>Тип почвы</Label>
            <Select value={f.soil_type} onChange={(e) => set("soil_type", e.target.value)}>
              {ref?.soils.map((s) => <option key={s.key} value={s.key}>{s.name_ru}</option>)}
            </Select>
          </label>
        </div>
        {(crop || soil) && (
          <p className="rounded-xl bg-stone-50 px-3 py-2 text-[11px] leading-relaxed text-stone-500">
            {crop && <>Kc {crop.kc_ini}/{crop.kc_mid}/{crop.kc_end}, сезон {crop.season_days} дн., корни до {crop.zr_max_m} м, p={crop.p}. </>}
            {soil && <>Почва: θFC {soil.theta_fc}, θWP {soil.theta_wp} → {soil.taw_mm_per_m} мм/м. </>}
            Источник: FAO-56.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <Label>Площадь, га</Label>
            <Input type="number" step="0.01" min="0.01" required value={f.area_ha} onChange={num("area_ha")} />
          </label>
          <label className="block">
            <Label hint="для стадии роста">Дата посева</Label>
            <Input type="date" value={f.planting_date} onChange={(e) => set("planting_date", e.target.value)} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <Label>Способ полива</Label>
            <Select value={f.irrigation_method} onChange={(e) => set("irrigation_method", e.target.value as FormState["irrigation_method"])}>
              {ref?.irrigation_methods.map((m) => <option key={m.key} value={m.key}>{m.name_ru} (КПД {m.efficiency * 100}%)</option>)}
            </Select>
          </label>
          <label className="block">
            <Label hint="насос/водовыпуск">Подача, м³/ч</Label>
            <Input type="number" step="1" min="1" required value={f.flow_rate_m3h} onChange={num("flow_rate_m3h")} />
          </label>
        </div>
        {method && <p className="text-[11px] text-stone-400">КПД — ориентировочное значение: {method.source}</p>}
        <fieldset className="rounded-xl border border-stone-200 p-3">
          <legend className="px-1 text-xs font-medium text-stone-700">Ваша текущая практика (база для оценки экономии)</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <Label>Полив каждые, дн.</Label>
              <Input type="number" min="1" max="60" required value={f.baseline_interval_days} onChange={num("baseline_interval_days")} />
            </label>
            <label className="block">
              <Label>Норма за полив, мм</Label>
              <Input type="number" min="1" max="300" required value={f.baseline_depth_mm} onChange={num("baseline_depth_mm")} />
            </label>
          </div>
        </fieldset>
        <label className="block">
          <Label hint="необязательно">Заметки</Label>
          <Textarea maxLength={2000} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
        </label>
        {!initial && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 accent-brand-700" checked={!!f.with_simulated_sensors} onChange={(e) => set("with_simulated_sensors", e.target.checked)} />
            <span>
              Добавить симулированные датчики (4 шт.)
              <span className="block text-xs text-stone-500">Для начала работы без оборудования. Данные будут помечены как «симуляция».</span>
            </span>
          </label>
        )}
      </div>
      <div className="space-y-3">
        <Label>Расположение — нажмите на карту</Label>
        <FieldMap height={340} points={[{ id: "new", lat: Number(f.latitude), lon: Number(f.longitude), label: f.name || "Поле" }]} onPick={(lat, lon) => setF((x) => ({ ...x, latitude: lat, longitude: lon }))} />
        <div className="grid grid-cols-3 gap-3">
          <label className="block">
            <Label>Широта</Label>
            <Input type="number" step="0.00001" min="39" max="43.5" required value={f.latitude} onChange={num("latitude")} />
          </label>
          <label className="block">
            <Label>Долгота</Label>
            <Input type="number" step="0.00001" min="69" max="80.5" required value={f.longitude} onChange={num("longitude")} />
          </label>
          <label className="block">
            <Label>Область</Label>
            <Select value={f.region} onChange={(e) => set("region", e.target.value)}>
              <option value="">—</option>
              {ref?.regions.map((r) => <option key={r}>{r}</option>)}
            </Select>
          </label>
        </div>
        {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{err}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {initial ? "Сохранить изменения" : "Создать поле"}
        </Button>
      </div>
    </form>
  );
}
