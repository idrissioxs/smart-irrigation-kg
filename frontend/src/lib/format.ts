export const nf = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined || Number.isNaN(v)
    ? "—"
    : new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(v);

// Server returns UTC ISO strings ("...Z"); display in Kyrgyzstan time.
const TZ = "Asia/Bishkek";
export const dt = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—";
export const dateOnly = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, day: "2-digit", month: "short" }).format(new Date(iso)) : "—";
export const timeOnly = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—";

// Engine returns local (Bishkek) wall-clock times without offset, e.g. "2026-07-15T05:00:00"
export const localWall = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const [d, t] = iso.split("T");
  const [, m, day] = d.split("-");
  return `${day}.${m} ${t?.slice(0, 5) ?? ""}`;
};

export const ago = (iso: string | null | undefined) => {
  if (!iso) return "нет данных";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "только что";
  if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
  if (s < 86400) return `${Math.floor(s / 3600)} ч назад`;
  return `${Math.floor(s / 86400)} дн назад`;
};

export const weekday = (isoDate: string) =>
  new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric" }).format(new Date(isoDate + "T12:00:00"));

export const PROVENANCE: Record<string, { label: string; cls: string; hint: string }> = {
  measured: { label: "измерено", cls: "bg-emerald-100 text-emerald-800", hint: "Показание реального датчика" },
  sensor: { label: "датчик", cls: "bg-emerald-100 text-emerald-800", hint: "Показание датчика" },
  simulated: { label: "симуляция", cls: "bg-violet-100 text-violet-800", hint: "Данные симулятора датчика — не реальное измерение" },
  demo: { label: "демо-данные", cls: "bg-violet-100 text-violet-800", hint: "Синтетические демо-данные — не наблюдения" },
  forecast: { label: "прогноз", cls: "bg-sky-100 text-sky-800", hint: "Прогноз погодной модели" },
  estimated: { label: "оценка", cls: "bg-amber-100 text-amber-800", hint: "Расчётная оценка по модели" },
  reference: { label: "FAO-56", cls: "bg-stone-100 text-stone-700", hint: "Справочное значение FAO-56" },
  user: { label: "введено", cls: "bg-stone-100 text-stone-700", hint: "Указано пользователем" },
};

export const URGENCY: Record<string, { label: string; cls: string; dot: string }> = {
  high: { label: "Срочно", cls: "bg-red-50 text-red-700 ring-red-200", dot: "bg-red-500" },
  medium: { label: "Скоро", cls: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  low: { label: "Отложить", cls: "bg-sky-50 text-sky-800 ring-sky-200", dot: "bg-sky-500" },
  none: { label: "В норме", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500" },
};

export const DECISION: Record<string, string> = {
  irrigate_now: "Полить сейчас",
  irrigate_24h: "Полить в течение 24 ч",
  postpone_rain: "Отложить: ожидается дождь",
  not_needed: "Полив не нужен",
  out_of_season: "Вне сезона",
  no_data: "Недостаточно данных",
};

export const SENSOR_ICON_COLOR: Record<string, string> = {
  soil_moisture: "text-emerald-700 bg-emerald-50",
  temperature: "text-orange-700 bg-orange-50",
  water_flow: "text-sky-700 bg-sky-50",
  water_level: "text-indigo-700 bg-indigo-50",
};

export const ANOMALY_STATUS: Record<string, string> = {
  open: "Открыто",
  acknowledged: "Принято в работу",
  resolved: "Устранено",
  false_alarm: "Ложное срабатывание",
};

export const confidenceLabel = (c: number) => (c >= 0.7 ? "высокая" : c >= 0.45 ? "средняя" : "низкая");
