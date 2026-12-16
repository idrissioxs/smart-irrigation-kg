"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Reading } from "@/lib/api";
import { timeOnly } from "@/lib/format";

export const SERIES_COLORS = ["#26794b", "#0284c7", "#d97706", "#7c3aed", "#db2777", "#0d9488"];
const axis = { fontSize: 11, fill: "#78716c" };

export function ReadingsChart({ data, unit, color = "#26794b", refLines = [], height = 220 }: { data: Reading[]; unit: string; color?: string; refLines?: { y: number; label: string; color?: string }[]; height?: number }) {
  const rows = data.map((r) => ({ t: new Date(r.ts).getTime(), v: r.value }));
  const id = `g${color.replace("#", "")}`;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#f0efed" vertical={false} />
        <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} scale="time" tickFormatter={(t) => timeOnly(new Date(t).toISOString())} tick={axis} minTickGap={40} />
        <YAxis tick={axis} width={44} domain={["auto", "auto"]} />
        <Tooltip labelFormatter={(t) => new Date(t as number).toLocaleString("ru-RU", { timeZone: "Asia/Bishkek" })} formatter={(v) => [`${Number(v).toFixed(1)} ${unit}`, "Значение"]} />
        {refLines.map((r) => (
          <ReferenceLine key={r.label} y={r.y} stroke={r.color ?? "#a8a29e"} strokeDasharray="4 4" label={{ value: r.label, position: "insideTopRight", fontSize: 10, fill: r.color ?? "#78716c" }} />
        ))}
        <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#${id})`} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function UsageBars({ data, keys, height = 280 }: { data: Record<string, number | string>[]; keys: string[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#f0efed" vertical={false} />
        <XAxis dataKey="date" tick={axis} tickFormatter={(d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`} minTickGap={16} />
        <YAxis tick={axis} width={56} />
        <Tooltip formatter={(v, n) => [`${Number(v).toLocaleString("ru-RU")} м³`, n]} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {keys.map((k, i) => (
          <Bar key={k} dataKey={k} stackId="a" fill={SERIES_COLORS[i % SERIES_COLORS.length]} radius={i === keys.length - 1 ? [4, 4, 0, 0] : 0} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function WeatherChart({ data, height = 260 }: { data: { label: string; tmax: number; tmin: number; precip: number; et0: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 0, left: -12, bottom: 0 }}>
        <CartesianGrid stroke="#f0efed" vertical={false} />
        <XAxis dataKey="label" tick={axis} />
        <YAxis yAxisId="t" tick={axis} width={40} />
        <YAxis yAxisId="mm" orientation="right" tick={axis} width={36} />
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar yAxisId="mm" dataKey="precip" name="Осадки, мм" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
        <Bar yAxisId="mm" dataKey="et0" name="ET0, мм" fill="#bbe3c9" radius={[4, 4, 0, 0]} />
        <Line yAxisId="t" dataKey="tmax" name="Т макс, °C" stroke="#ea580c" strokeWidth={2} dot={false} />
        <Line yAxisId="t" dataKey="tmin" name="Т мин, °C" stroke="#0284c7" strokeWidth={2} dot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
