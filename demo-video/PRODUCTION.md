# Производство Demo Video — Smart Irrigation KG

Главный агент (сессия Claude Code) — координатор. Он не монтирует и не пишет сценарий сам: он делегирует
задачи субагентам из `.claude/agents/`, проверяет их результаты и ведёт этот файл (раздел «Журнал»).

## Владение файлами (один писатель на папку)

| Папка | Пишет | Читают |
|---|---|---|
| `demo-video/PRODUCTION.md` | координатор | все |
| `demo-video/01-product/` | product-analyst | все |
| `demo-video/02-script/` | scriptwriter | все |
| `demo-video/03-storyboard/` | storyboard-director | все |
| `demo-video/04-motion/` | motion-designer | video-editor, quality-reviewer |
| `demo-video/05-edit/`, `demo-video/output/` | video-editor | quality-reviewer |
| `demo-video/06-qa/` | quality-reviewer | все |
| `demo-video/tools/` | product-analyst (установка Playwright/Pillow); остальные — только запуск | все |
| `demo-video/assets/` | только пользователь (своя озвучка, лицензионная музыка) | video-editor |
| `backend/`, `frontend/`, `docs/`, `README.md` | **никто** — продукт не меняется | все |

Два агента никогда не пишут в одну папку. Если агенту нужно изменение в чужой папке — он сообщает координатору.

## Конвейер

```
1. product-analyst ──────────────► 01-product (карта, скриншоты, allowlist фактов)
2. scriptwriter ─────────────────► 02-script
3. ┌ storyboard-director ────────► 03-storyboard          (параллельно)
   └ quality-reviewer (сценарий) ► 06-qa/review-script-*
   → если QA = NEEDS WORK/FAIL: scriptwriter правит, затем шаг 3 повторяется
4. ┌ motion-designer ────────────► 04-motion               (параллельно)
   └ video-editor, фаза 1 ───────► 05-edit/captures, audio
5. video-editor, фаза 2 ─────────► output/smart-irrigation-kg-demo.mp4
6. quality-reviewer (финал) ─────► 06-qa/review-final-*
   → исправления маршрутизируются владельцу папки, затем повтор шага 6 (не более 3 кругов)
```

Параллельные шаги запускаются одним сообщением с несколькими вызовами Agent.

## Неизменные правила
- Только реальные экраны и записи работающего приложения; никаких макетов интерфейса.
- Никаких выдуманных функций, процентов экономии воды, результатов испытаний — только `01-product/claims-allowlist.md`.
- Симуляция датчиков и демо-погода называются честно.
- Сборка — FFmpeg (установлен: `ffmpeg 9.1`, WinGet Gyan.FFmpeg).
- Ничего не скачивать (музыку, голоса) без разрешения пользователя; Playwright ставится только в `demo-video/tools/`.

## Журнал
<!-- координатор добавляет сюда: дата, шаг, агент, результат, вердикт QA -->
- 2026-12-17 · шаг 1 · product-analyst · feature-map (62 функции), claims-allowlist, 33 реальных скриншота, приложение запущено (API :8000, веб :3000). Не снято: «Добавить датчик»/ключ, Swagger (требуют ввода данных).
- 2026-12-17 · шаг 2 · scriptwriter · script.md (12 сцен, ~80 с, 172 слова), voiceover.txt, subtitles.srt. Открытые вопросы к пользователю: формулировка проблемы, финал, кыргызская фраза, голос, плитка −28 %.
- 2026-12-17 · шаг 3 · quality-reviewer (script) · NEEDS WORK: 0 blocker, 7 major, 9 minor — `06-qa/review-script-20261217-2329.md`. Найдена ошибка продукта (не правим): `backend/app/services/engine.py:184` помечает температуру источником "sensor" даже при симуляции.
- 2026-12-17 · шаг 3 · storyboard-director · storyboard.md, shots.json (23 записи, 80,0 с, варианты A/B для плитки −28 %), 22 опорных SVG-кадра. Риски: S16/S18 без скриншота после прокрутки, баннер «Демо-режим» уходит при прокрутке.
- 2026-12-17 · шаг 3 (повтор) · scriptwriter · v2 по QA: major 3, 7 и все minor исправлены; 80 с, 166 слов. На согласование пользователю: фраза о проблеме, финал, плитка −28 %.
- 2026-12-17 · согласование · пользователь · сценарий v3 одобрен: проблема 1A, финал 2B, «−28 %» не показывать (кадрировать, сцены 3 и 10), озвучка — черновой TTS Windows.
- 2026-12-17 · шаг 3 (v3) · storyboard-director · 21 кадр, 80,0 с, вариант B; маски для «−23 %», плашки badge/banner_plate, Сузак первым в REC-2.
- 2026-12-17 · шаг 4 · запущены параллельно: motion-designer (04-motion), video-editor/captures (05-edit/captures, build), video-editor/audio (05-edit/audio, subtitles; edge-tts ru-RU-DmitryNeural — разрешено пользователем). Русского голоса SAPI в Windows нет.
- 2026-12-18 · шаг 4 · video-editor/captures · 17 капч 3840×2160 30 fps, маски −X %/−28 %/X-Device-Key вшиты, Сузак без фолбэка; отклонения переданы motion-designer.
- 2026-12-18 · шаг 4 · motion-designer · 21 фильтр + 67 оверлеев, рендер через libplacebo (GPU), переходы A–F, итог 80,0 с; −28/−23/−20 % нет ни в одном оверлее.
- 2026-12-18 · шаг 4 · video-editor/audio · остановлен пользователем до создания аудио; озвучки нет. Скрипты в `tools/tts/` не проверены и не коммитятся.
- 2026-12-18 · шаги 5–6 · координатор (по указанию пользователя: собрать без озвучки) · `bash 05-edit/build/build.sh` → `output/smart-irrigation-kg-demo.mp4`: 80,0 с, 1920×1080, 30 fps, H.264 High yuv420p bt709 + тихая AAC-дорожка 48 кГц, faststart, 27,8 МБ; субтитры вшиты + `output/smart-irrigation-kg-demo.srt`. blackdetect: чёрных кадров нет. freezedetect: статика 5,5–8,2 и 8,6–12,3 с (лендинг под субтитрами) и 76,2–78,8 с (финальный титр) — намеренно. Контактный лист `06-qa/frames/final/contact.png` осмотрен: −28/−23/−20 % не видны, личных данных нет. Полный QA-агент не запускался.
- 2026-12-18 · озвучка · координатор · `05-edit/build/voiceover.py` (edge-tts, тайминги SRT, видео → `output/smart-irrigation-kg-demo-voice.mp4`, оригинал не трогается). Не выполнено: сервис edge-tts закрывает соединение (1006) на любом тексте длиннее одного слова (Dmitry, Svetlana, Guy). Видео без озвучки не изменено.
- 2026-12-18 · озвучка · координатор · edge-tts ru-RU-DmitryNeural, 19 фраз (кэш в `05-edit/audio/parts/`), фразы подряд без наложений, темп ×1,10–1,40; финальный титр продлён на 3,3 с → `output/smart-irrigation-kg-demo-voice.mp4`: 83,3 с, H.264 + AAC 48 кГц стерео, −16,1 LUFS, пик −4,4 dBFS. Речь отстаёт от вшитых субтитров до 1,4 с в сценах 9–11. Оригинал без озвучки не изменён.
- 2026-12-18 · питч · координатор · шаблон Hack Bishkek 2026 заполнен (трек Lalafo): `pitch/smart-irrigation-kg-pitch.pptx`, 7 слайдов; сборка `pitch/work/build_deck.py`, рендер-проверка через PowerPoint (`render.ps1`). Доказательства: kaktus.media (цитата Сокеева, 02.02.2023), water.gov.kg, ФАО; 30/30 автотестов прогнаны 18.12.
- 2026-12-18 · питч v2 · координатор · команда Lightning; новый слайд «Совет меняется вместе с данными» (реальные кадры 15 % → «Полить сейчас», 29 % → «Полив не нужен», дождь → «Отложить») с полосой «Честно»; полоса «Статус» на слайде результатов. 8 слайдов, проверено рендером PowerPoint.
