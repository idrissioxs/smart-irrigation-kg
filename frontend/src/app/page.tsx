import Link from "next/link";
import { Activity, ArrowRight, Bot, CloudSun, Droplets, FlaskConical, Gauge, ShieldAlert, Sprout, Waves } from "lucide-react";
import { Logo } from "@/components/AppShell";
import DemoLoginButton from "@/components/DemoLoginButton";

const FEATURES = [
  { icon: Droplets, title: "Умные рекомендации", text: "Когда поливать и сколько воды подать — по водному балансу FAO-56 с учётом культуры, почвы, стадии роста и прогноза." },
  { icon: Activity, title: "IoT-датчики", text: "Влажность почвы, температура, расход и уровень воды. Открытый API для реальных устройств и встроенный симулятор." },
  { icon: ShieldAlert, title: "Обнаружение потерь", text: "Сравнение ожидаемого и фактического расхода, расход вне полива, нестабильная подача — с уровнем уверенности." },
  { icon: CloudSun, title: "Погода", text: "Прогноз на 7 дней и эвапотранспирация ET0 из Open-Meteo. Дождь в прогнозе — полив откладывается." },
  { icon: Bot, title: "AI-ассистент", text: "Объясняет состояние поля и каждую рекомендацию простым языком. Не придумывает измерений." },
  { icon: Gauge, title: "Аналитика воды", text: "Фактический расход по полям, сравнение с вашей текущей практикой, оценка экономии." },
];

const STEPS = [
  ["Добавьте поле", "Культура, почва, площадь и точка на карте OpenStreetMap."],
  ["Подключите данные", "Реальные датчики через API или симулятор для старта."],
  ["Получите рекомендацию", "Нужно ли поливать, когда, сколько м³ и почему."],
  ["Контролируйте воду", "Журнал поливов, аналитика и предупреждения о потерях."],
];

export default function Landing() {
  return (
    <div className="bg-white">
      <header className="absolute inset-x-0 top-0 z-10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
          <Logo light />
          <nav className="flex items-center gap-2 text-sm">
            <Link href="/login" className="rounded-xl px-3 py-2 text-brand-100 hover:text-white">
              Войти
            </Link>
            <Link href="/register" className="rounded-xl bg-white px-4 py-2 font-medium text-brand-900 hover:bg-brand-50">
              Регистрация
            </Link>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden bg-brand-950 pb-24 pt-36 text-white">
        <div className="pointer-events-none absolute inset-0 opacity-40 [background:radial-gradient(60%_60%_at_80%_10%,#26794b_0%,transparent_60%),radial-gradient(40%_50%_at_10%_90%,#1f613e_0%,transparent_70%)]" />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-5 lg:grid-cols-[1.15fr_1fr] lg:items-center">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-brand-100">
              <Sprout className="h-3.5 w-3.5 text-lime-accent" /> AgriTech для фермеров Кыргызстана
            </p>
            <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
              Каждая капля воды — <span className="text-lime-accent">точно в корни</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-brand-100/85">
              Smart Irrigation KG подсказывает, когда и сколько поливать, объясняет каждое решение и замечает возможные потери воды в каналах и трубах.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <DemoLoginButton />
              <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/25 px-6 font-medium hover:bg-white/10">
                Создать аккаунт <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <p className="mt-4 text-xs text-brand-200/70">Демо работает без датчиков и без API-ключей. Данные в демо симулированы.</p>
          </div>
          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur">
            <div className="rounded-2xl bg-white p-5 text-stone-900 shadow-2xl">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Сокулук — картофель</p>
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 ring-1 ring-red-200">Срочно</span>
              </div>
              <p className="mt-3 text-3xl font-semibold tabular">
                82 <span className="text-base font-normal text-stone-500">мм · ~9 800 м³</span>
              </p>
              <p className="mt-1 text-xs text-stone-500">Начать завтра в 05:00 · ~25 ч при 400 м³/ч</p>
              <div className="mt-4 space-y-2 text-xs">
                {[["Влажность почвы", "15,2 %", "симуляция"], ["Дефицит Dr / порог RAW", "49 / 18 мм", "оценка"], ["ET0 сегодня", "6,0 мм", "прогноз"]].map(([a, b, c]) => (
                  <div key={a} className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2">
                    <span className="text-stone-600">{a}</span>
                    <span className="font-medium tabular">
                      {b} <span className="ml-1 rounded-full bg-stone-200/70 px-1.5 py-0.5 text-[10px] font-normal text-stone-600">{c}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="grid gap-8 md:grid-cols-3">
          {[
            ["Устаревшая инфраструктура", "Значительная часть воды теряется при транспортировке по каналам и арыкам до поля."],
            ["Полив «на глаз»", "Без данных о влажности почвы и погоде легко перелить или недолить — это потери урожая и воды."],
            ["Дефицит воды", "Маловодные годы бьют по урожаю и по энергетике страны, зависящей от гидроресурсов."],
          ].map(([h, p]) => (
            <div key={h} className="border-l-2 border-brand-500 pl-4">
              <h3 className="font-semibold text-stone-900">{h}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">{p}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-[#f7f8f6] py-20">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-3xl font-semibold tracking-tight text-stone-900">Всё для точного полива</h2>
          <p className="mt-2 max-w-2xl text-stone-600">Одна система — от датчика в поле до решения фермера.</p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl border border-stone-200 bg-white p-6">
                <span className="inline-grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="text-3xl font-semibold tracking-tight">Как это работает</h2>
        <ol className="mt-10 grid gap-6 md:grid-cols-4">
          {STEPS.map(([h, p], i) => (
            <li key={h} className="rounded-2xl border border-stone-200 p-5">
              <span className="text-sm font-semibold text-brand-600">0{i + 1}</span>
              <h3 className="mt-2 font-semibold">{h}</h3>
              <p className="mt-1 text-sm text-stone-600">{p}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-brand-950 py-20 text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 md:grid-cols-2">
          <div>
            <FlaskConical className="h-8 w-8 text-lime-accent" />
            <h2 className="mt-4 text-3xl font-semibold tracking-tight">Наука, а не догадки</h2>
            <p className="mt-4 leading-relaxed text-brand-100/85">
              Движок использует документированную методику FAO Irrigation and Drainage Paper No. 56: эталонная эвапотранспирация ET0,
              коэффициенты культуры Kc по стадиям, доступная влага почвы TAW/RAW и водный баланс корневой зоны.
            </p>
          </div>
          <ul className="space-y-3 text-sm">
            {[
              "Каждое число помечено: измерено, симуляция, прогноз или оценка",
              "Каждая рекомендация раскрывается пошагово с формулами",
              "Допущения указаны явно; параметры требуют локальной калибровки",
              "Аномалии расхода — это предупреждения с уровнем уверенности, а не «доказанные утечки»",
            ].map((x) => (
              <li key={x} className="flex gap-3 rounded-xl bg-white/5 p-4">
                <Waves className="mt-0.5 h-4 w-4 shrink-0 text-lime-accent" />
                {x}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-8 text-sm text-stone-500 sm:flex-row">
        <Logo />
        <p>© {new Date().getFullYear()} Smart Irrigation KG · MVP</p>
      </footer>
    </div>
  );
}
