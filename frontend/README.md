# Smart Irrigation KG — веб

Next.js 15 (App Router) + TypeScript + Tailwind 4. Запросы `/api/*` проксируются на FastAPI (`BACKEND_URL`,
по умолчанию `http://127.0.0.1:8000`; значение фиксируется при `next build`).

```powershell
npm ci
npm run dev        # разработка, http://localhost:3000
npm run build      # production-сборка (standalone)
npm run start      # запуск собранной версии
```

Проверки: `npx tsc --noEmit`, `npx eslint src`. Общие инструкции — в корневом README.
