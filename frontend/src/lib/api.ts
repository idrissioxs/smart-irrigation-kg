// Typed API client. All requests go to same-origin /api (proxied to FastAPI).

export class ApiError extends Error {
  status: number;
  errors?: { field: string; message: string }[];
  constructor(status: number, message: string, errors?: { field: string; message: string }[]) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      credentials: "same-origin",
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : init.body,
      ...rest,
    });
  } catch {
    throw new ApiError(0, "Сервер недоступен. Проверьте, что backend запущен.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errs = data?.errors as { field: string; message: string }[] | undefined;
    const msg =
      typeof data?.detail === "string"
        ? data.detail + (errs?.length ? ": " + errs.map((e) => `${e.field} — ${e.message}`).join("; ") : "")
        : `Ошибка ${res.status}`;
    if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/")) {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.href = `/login?next=${next}`;
    }
    throw new ApiError(res.status, msg, errs);
  }
  return data as T;
}

// ---- types -------------------------------------------------------------------

export type Provenance = "measured" | "simulated" | "forecast" | "estimated" | "reference" | "user" | "sensor";

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: string;
  phone: string | null;
  region: string | null;
  language: "ru" | "ky" | "en";
  settings: {
    weather_mode?: "live" | "demo";
    notify_irrigation?: boolean;
    notify_anomaly?: boolean;
    notify_sensor?: boolean;
    notify_weather?: boolean;
  };
  is_demo: boolean;
  created_at: string;
}

export interface Field {
  id: number;
  name: string;
  crop: string;
  soil_type: string;
  area_ha: number;
  latitude: number;
  longitude: number;
  region: string | null;
  planting_date: string | null;
  irrigation_method: "furrow" | "sprinkler" | "drip";
  flow_rate_m3h: number;
  baseline_interval_days: number;
  baseline_depth_mm: number;
  notes: string | null;
  created_at: string;
}

export interface Step {
  title: string;
  formula: string;
  result: string;
  provenance: Provenance;
}
export interface InputItem {
  key: string;
  label: string;
  value: string | number | null;
  unit: string | null;
  provenance: Provenance;
  source?: string | null;
}

export interface WaterStatus {
  theta_pct: number | null;
  theta_fc_pct: number;
  theta_wp_pct: number;
  theta_threshold_pct: number;
  depletion_mm: number;
  depletion_provenance: Provenance;
  taw_mm: number;
  raw_mm: number;
  p: number;
  ks: number;
  root_depth_m: number;
  kc: number;
  et0_mm: number;
  etc_mm: number;
  rain_48h_mm: number;
  available_pct: number | null;
}

export interface Savings {
  horizon_days: number;
  baseline_m3: number;
  smart_m3: number;
  savings_m3: number;
  savings_pct: number | null;
  baseline_description: string;
  note: string;
}

export interface EngineDetails {
  decision: "irrigate_now" | "irrigate_24h" | "postpone_rain" | "not_needed" | "out_of_season" | "no_data";
  should_irrigate: boolean;
  urgency: "none" | "low" | "medium" | "high";
  summary: string;
  stage?: string;
  stage_ru?: string;
  days_after_planting?: number | null;
  inputs: InputItem[];
  steps: Step[];
  assumptions: string[];
  weather_source: string;
  weather_is_demo: boolean;
  water_status: WaterStatus | null;
  savings: Savings | null;
  recommended_start_local?: string | null;
  next_check_local?: string | null;
  timing_note?: string | null;
  days_until_needed?: number | null;
  efficiency: number;
  irrigation_in_progress?: boolean;
}

export interface Recommendation {
  id: number;
  field_id: number;
  created_at: string;
  should_irrigate: boolean;
  urgency: EngineDetails["urgency"];
  net_depth_mm: number;
  gross_depth_mm: number;
  volume_m3: number;
  duration_h: number | null;
  recommended_start: string | null;
  next_check_at: string | null;
  summary: string;
  details: EngineDetails;
}

export interface Irrigation {
  id: number;
  field_id: number;
  started_at: string;
  ended_at: string | null;
  planned_volume_m3: number | null;
  volume_m3: number | null;
  volume_source: string;
  recommendation_id: number | null;
  notes: string | null;
}

export interface Sensor {
  id: number;
  field_id: number;
  type: "soil_moisture" | "temperature" | "water_flow" | "water_level";
  name: string;
  device_uid: string;
  is_simulated: boolean;
  last_value: number | null;
  last_seen: string | null;
  created_at: string;
  field_name?: string;
  unit?: string;
  type_name?: string;
  online?: boolean;
  sim_state?: Record<string, unknown> | null;
}

export interface Reading {
  ts: string;
  value: number;
  is_simulated: boolean;
}

export interface Anomaly {
  id: number;
  field_id: number;
  kind: string;
  detected_at: string;
  confidence: number;
  expected_value: number | null;
  actual_value: number | null;
  unit: string | null;
  estimated_loss_m3: number | null;
  status: "open" | "acknowledged" | "resolved" | "false_alarm";
  title: string;
  description: string;
  details: Record<string, unknown>;
  is_simulated_data: boolean;
}

export interface Notification {
  id: number;
  field_id: number | null;
  type: string;
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface DailyWeather {
  date: string;
  tmax: number;
  tmin: number;
  precip_mm: number;
  et0_mm: number;
  et0_method: string;
  wind_max: number;
  rh_mean: number | null;
  is_forecast: boolean;
}
export interface HourlyWeather {
  time: string;
  temperature: number;
  humidity: number;
  precipitation: number;
  wind_speed: number;
  et0_mm: number;
}
export interface Weather {
  source: string;
  is_demo: boolean;
  fetched_at: string;
  timezone: string;
  current: { time: string; temperature: number; humidity: number; precipitation: number; wind_speed: number };
  daily: DailyWeather[];
  hourly: HourlyWeather[];
  notes: string[];
  latitude: number;
  longitude: number;
  mode: string;
  cached?: boolean;
  stale?: boolean;
}

export interface Reference {
  crops: { key: string; name_ru: string; name_en: string; kc_ini: number; kc_mid: number; kc_end: number; stages: number[]; season_days: number; zr_max_m: number; p: number; source: string }[];
  soils: { key: string; name_ru: string; name_en: string; theta_fc: number; theta_wp: number; taw_mm_per_m: number; source: string }[];
  irrigation_methods: { key: string; name_ru: string; name_en: string; efficiency: number; source: string }[];
  sensor_types: { key: string; name_ru: string; unit: string; min: number; max: number }[];
  regions: string[];
}

export interface UsageReport {
  period_days: number;
  fields: { field_id: number; name: string; crop: string; area_ha: number; applied_m3: number; metered_m3: number; manual_m3: number; events: number; baseline_m3: number; method: string; per_ha_m3: number; vs_baseline_pct: number | null }[];
  series: ({ date: string; total: number } & Record<string, number | string>)[];
  field_names: string[];
  totals: { applied_m3: number; baseline_m3: number; difference_m3: number; difference_pct: number | null; area_ha: number; per_ha_m3: number; events: number; possible_loss_m3: number; anomalies: number };
  notes: string[];
}
