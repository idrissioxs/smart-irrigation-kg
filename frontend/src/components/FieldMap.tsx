"use client";

import dynamic from "next/dynamic";
import type { MapPoint } from "./MapInner";

const MapInner = dynamic(() => import("./MapInner"), {
  ssr: false,
  loading: () => <div className="grid h-full min-h-60 place-items-center bg-stone-100 text-sm text-stone-500">Карта загружается…</div>,
});

export type { MapPoint };

export default function FieldMap(props: { points: MapPoint[]; onPick?: (lat: number, lon: number) => void; onSelect?: (p: MapPoint) => void; height?: number }) {
  return (
    <div className="overflow-hidden rounded-2xl">
      <MapInner {...props} />
    </div>
  );
}

export const URGENCY_COLOR: Record<string, string> = { high: "#dc2626", medium: "#d97706", low: "#0284c7", none: "#26794b" };
