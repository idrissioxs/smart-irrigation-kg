# Архитектура Smart Irrigation KG

## Выбор стека

| Слой | Выбор | Почему |
|---|---|---|
| Веб | Next.js 15 + TypeScript, Tailwind 4 | App Router, SSR-ready, один язык типов; standalone-сборка для Docker |
| Графики / карты | Recharts, Leaflet + OpenStreetMap | бесплатно, без ключей, работает в Кыргызстане |
| API | FastAPI + pydantic v2 | быстрая валидация, автодокументация OpenAPI, Python — язык агрономических/ML-библиотек |
| БД | PostgreSQL (prod), SQLite (локально) | одна схема через SQLAlchemy 2 + Alembic |
| Погода | Open-Meteo | бесплатно, без ключа, отдаёт FAO PM ET0 |
| LLM (опц.) | Claude API | ассистент формулирует ответ по фактам; без ключа — правила |

## Модули бэкенда (`backend/app`)

- `config.py` — настройки из окружения; production требует `JWT_SECRET`.
- `models.py` — User, Field, Sensor, SensorReading, IrrigationEvent, Recommendation, Anomaly, Notification,
  WeatherCache, ChatMessage. Каскадное удаление.
- `agronomy.py` — справочники FAO-56: культуры (Kc, стадии, Zr, p), почвы (θFC, θWP), способы полива (КПД),
  типы датчиков (физические диапазоны).
- `services/engine.py` — чистая функция `compute()` (без БД), легко тестируется и заменяется ML-моделью.
- `services/et0.py` — Ra и Hargreaves-Samani.
- `services/weather.py` — Open-Meteo → кэш 30 мин → устаревший кэш → демо-данные (всегда помечены).
- `services/field_service.py` — сбор входов движка, сохранение рекомендаций и уведомлений.
- `services/leaks.py` — детекторы аномалий и дедупликация (12 ч).
- `services/simulator.py` — фоновая задача: каждые 30 с один «час» симуляции для всех симулированных датчиков.
- `services/assistant.py` — определение намерения → факты из БД → ответ (правила или Claude).
- `routers/` — auth, users, fields, sensors (+ IoT), misc (погода, панель, аналитика, аномалии, уведомления, ассистент).

## Происхождение данных

Каждое число в рекомендации помечено: `measured`/`sensor` (реальный датчик), `simulated` (симулятор),
`forecast` (погодная модель), `estimated` (расчёт), `reference` (табличное FAO-56), `user` (введено).
Показания хранят `is_simulated`; аномалии — `is_simulated_data`. Интерфейс показывает эти метки везде.

## Путь к ML

`engine.compute()` принимает dataclass-входы и возвращает решение со шагами — его можно обернуть моделью,
которая корректирует Kc/θFC по накопленным парам «полив → отклик влажности». Таблица `sensor_readings`
и `irrigation_events` — готовый обучающий набор, `anomalies.status` (устранено / ложное) — разметка для детектора.

## Масштабирование

- Симулятор и ограничение попыток входа — в процессе API: при нескольких экземплярах вынести в отдельный
  воркер и Redis.
- Индекс `(sensor_id, ts)` на показаниях; для больших объёмов — TimescaleDB или партиционирование по времени.
- Приём IoT — синхронный пакетами до 500; при росте — очередь (MQTT → брокер → воркер).
