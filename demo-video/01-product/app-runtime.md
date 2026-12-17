# Запущенное приложение (для записи экрана)

Запущено product-analyst 2026-12-17 ~23:15 (локальное время), код не менялся. Процессы отвязаны (`Start-Process -WindowStyle Hidden`).

| Что | URL | PID (запущенный) | PID (слушает порт) | Команда |
|---|---|---|---|---|
| API (FastAPI, SQLite `backend/sikg.db`) | http://127.0.0.1:8000 (Swagger: /api/docs) | 11240 (`C:\venvs\sikg\Scripts\python.exe`) | 19968 (дочерний python) | `C:\venvs\sikg\Scripts\python.exe -m uvicorn app.main:app --port 8000` (cwd `backend`) |
| Веб (Next.js 15, `next start`, после `npm run build`) | http://localhost:3000 | 16172 (`cmd /c npm run start`) | 2876 (`node … next start`) | `npm run start` (cwd `frontend`) |

- venv: `C:\venvs\sikg` (короткий путь, вне репозитория), установлено `backend/requirements.txt`.
- Логи: `demo-video/01-product/runtime/backend.{out,err}.log`, `frontend.{out,err}.log` (`*.log` в .gitignore).
- Проверка: `curl http://127.0.0.1:8000/api/health` → `{"status":"ok","env":"development","db":"sqlite","simulator":true,"llm":false}`.
- Состояние данных: в конце съёмки выполнен «Настройки → Сбросить демо» — демо-аккаунт в исходном состоянии.
  Фоновый симулятор каждые 30 с продвигает «1 час» (×120), поэтому влажность и т.п. медленно меняются.
  Перед записью экрана снова нажмите «Настройки → Сбросить демо», чтобы получить Сокулук 15,2 % и «Полить сейчас».

## Остановка (только эти процессы)

```powershell
taskkill /PID 11240 /T /F   # API (вместе с дочерним 19968)
taskkill /PID 16172 /T /F   # веб (cmd → npm → node 2876)
```
Если PID изменились (перезагрузка и т.п.): `netstat -ano | findstr ":8000 :3000"` и `taskkill /PID <pid> /T /F`.

## Перезапуск

```powershell
cd "C:\Users\nural\Claude Code\Smart Irrigation KG MVP\backend"
Start-Process C:\venvs\sikg\Scripts\python.exe -ArgumentList "-m","uvicorn","app.main:app","--port","8000" -WindowStyle Hidden
cd ..\frontend
Start-Process cmd.exe -ArgumentList "/c","npm run start" -WindowStyle Hidden
```

## Скриншоты / автоматизация
- Playwright: `demo-video/tools/` (`node_modules/` игнорируется через `demo-video/tools/.gitignore`), браузер — системный Edge (`channel: 'msedge'`), браузеры Playwright не скачивались.
- Скрипт: `demo-video/tools/screenshots.js` (`cd demo-video/tools && node screenshots.js`). Сам делает сброс демо в начале и в конце.
  Тексты всех снятых экранов: `demo-video/01-product/runtime/ui-text/*.txt`.
