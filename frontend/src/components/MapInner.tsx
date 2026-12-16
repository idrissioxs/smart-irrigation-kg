"use client";

import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { useEffect } from "react";

export type MapPoint = { id: number | string; lat: number; lon: number; label: string; color?: string; href?: string };

function Fit({ points }: { points: MapPoint[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length > 1) map.fitBounds(points.map((p) => [p.lat, p.lon]) as [number, number][], { padding: [40, 40] });
    else if (points.length === 1) map.setView([points[0].lat, points[0].lon], 11);
  }, [points, map]);
  return null;
}

function Picker({ onPick }: { onPick?: (lat: number, lon: number) => void }) {
  useMapEvents({ click: (e) => onPick?.(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5))) });
  return null;
}

export default function MapInner({ points, onPick, onSelect, height = 360 }: { points: MapPoint[]; onPick?: (lat: number, lon: number) => void; onSelect?: (p: MapPoint) => void; height?: number }) {
  return (
    <MapContainer center={[41.5, 74.5]} zoom={6} style={{ height, width: "100%" }} scrollWheelZoom={false}>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Fit points={points} />
      <Picker onPick={onPick} />
      {points.map((p) => (
        <CircleMarker
          key={p.id}
          center={[p.lat, p.lon]}
          radius={10}
          pathOptions={{ color: "#fff", weight: 2, fillColor: p.color ?? "#26794b", fillOpacity: 0.95 }}
          eventHandlers={{ click: () => onSelect?.(p) }}
        >
          <Tooltip direction="top" offset={[0, -8]}>
            {p.label}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
