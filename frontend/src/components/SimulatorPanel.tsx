"use client";

import { useState } from "react";
import { FlaskConical, Play, RotateCcw, Square, StepForward, WifiOff, Zap } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/lib/hooks";
import { Button, Card, CardHeader } from "./ui";

export default function SimulatorPanel({ fieldId, irrigating, moisture, onChanged }: { fieldId: number; irrigating: boolean; moisture?: number | null; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [val, setVal] = useState<number>(moisture ? Math.round(moisture * 10) / 10 : 20);

  const run = async (action: string, value?: number, msg?: string) => {
    setBusy(action);
    try {
      await api(`/fields/${fieldId}/simulator`, { method: "POST", json: { action, value } });
      if (action === "set_moisture") await api(`/fields/${fieldId}/recommendation`, { method: "POST" });
      toast(msg ?? "Готово");
      onChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Ошибка", "err");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="border-violet-200">
      <CardHeader
        icon={<FlaskConical className="h-4 w-4 text-violet-600" />}
        title="Симулятор датчиков"
        subtitle="Демонстрация без оборудования. Все значения помечаются как «симуляция»."
      />
      <div className="space-y-4 p-5">
        <div>
          <label htmlFor={`m-${fieldId}`} className="flex items-baseline justify-between text-xs font-medium text-stone-700">
            Задать влажность почвы <span className="text-base font-semibold text-violet-700 tabular">{val.toFixed(1)} %</span>
          </label>
          <input id={`m-${fieldId}`} type="range" min={5} max={40} step={0.5} value={val} onChange={(e) => setVal(Number(e.target.value))} className="mt-2 w-full accent-violet-600" />
          <Button size="sm" variant="outline" className="mt-2" loading={busy === "set_moisture"} onClick={() => run("set_moisture", val, `Влажность ${val} % записана, рекомендация пересчитана`)}>
            Записать показание и пересчитать
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {irrigating ? (
            <Button size="sm" variant="secondary" loading={busy === "stop_irrigation"} onClick={() => run("stop_irrigation", undefined, "Полив остановлен")}><Square className="h-3.5 w-3.5" />Стоп полив</Button>
          ) : (
            <Button size="sm" variant="secondary" loading={busy === "start_irrigation"} onClick={() => run("start_irrigation", undefined, "Полив запущен (симуляция)")}><Play className="h-3.5 w-3.5" />Старт полив</Button>
          )}
          <Button size="sm" variant="secondary" loading={busy === "tick"} onClick={() => run("tick", undefined, "Симуляция продвинута на 1 шаг")}><StepForward className="h-3.5 w-3.5" />Шаг симуляции</Button>
          <Button size="sm" variant="outline" className="border-red-200 text-red-700 hover:bg-red-50" loading={busy === "inject_leak"} onClick={() => run("inject_leak", undefined, irrigating ? "Внесена аномалия: расход +35 %" : "Внесена аномалия: расход вне полива")}><Zap className="h-3.5 w-3.5" />Аномалия расхода</Button>
          <Button size="sm" variant="outline" loading={busy === "sensor_offline"} onClick={() => run("sensor_offline", undefined, "Датчик влажности переведён в офлайн")}><WifiOff className="h-3.5 w-3.5" />Отключить датчик</Button>
        </div>
        <Button size="sm" variant="ghost" loading={busy === "clear_faults"} onClick={() => run("clear_faults", undefined, "Неисправности сброшены")}><RotateCcw className="h-3.5 w-3.5" />Сбросить неисправности</Button>
        <p className="text-[11px] leading-relaxed text-stone-400">
          Фоновая симуляция идёт автоматически каждые 30 с (ускорение времени ×120). Аномалия во время полива завышает показания расходомера; без полива — создаёт расход вне сеанса.
        </p>
      </div>
    </Card>
  );
}
