"""Smart Irrigation KG — FastAPI application entry point."""
from __future__ import annotations

import asyncio
import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import get_settings
from .database import SessionLocal
from .routers import auth, fields, misc, sensors, users

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("sikg")


def _init_db() -> None:
    """Apply Alembic migrations (creates tables on first run), then seed the demo account."""
    from alembic import command
    from alembic.config import Config
    import os

    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    cfg = Config(os.path.join(here, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(here, "alembic"))
    cfg.set_main_option("sqlalchemy.url", get_settings().database_url)
    cfg.attributes["skip_logging"] = True
    command.upgrade(cfg, "head")
    from .seed import ensure_demo
    db = SessionLocal()
    try:
        ensure_demo(db)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    if s.env != "test":
        _init_db()
    stop = asyncio.Event()
    task = None
    if s.simulator_enabled and s.env != "test":
        from .services.simulator import run_forever
        task = asyncio.create_task(run_forever(stop))
    yield
    stop.set()
    if task:
        await task


settings = get_settings()
app = FastAPI(
    title="Smart Irrigation KG API",
    version="1.0.0",
    description="REST API интеллектуальной системы управления поливом. Документация: /api/docs. "
                "Данные помечаются как measured / simulated / forecast / estimated.",
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url="/api/redoc",
)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def request_log_and_headers(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
    t0 = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        log.exception("Unhandled error rid=%s %s %s", rid, request.method, request.url.path)
        response = JSONResponse({"detail": "Внутренняя ошибка сервера", "request_id": rid}, status_code=500)
    ms = (time.perf_counter() - t0) * 1000
    if request.url.path.startswith("/api"):
        log.info("%s %s -> %s %.0fms rid=%s", request.method, request.url.path, response.status_code, ms, rid)
    response.headers["X-Request-ID"] = rid
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    errs = [{"field": ".".join(str(x) for x in e["loc"][1:]), "message": e["msg"]} for e in exc.errors()]
    return JSONResponse({"detail": "Ошибка валидации данных", "errors": errs}, status_code=422)


@app.exception_handler(StarletteHTTPException)
async def http_handler(_: Request, exc: StarletteHTTPException):
    return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=getattr(exc, "headers", None))


@app.get("/api/health", tags=["health"])
def health():
    s = get_settings()
    return {"status": "ok", "env": s.env, "db": s.database_url.split(":")[0],
            "simulator": s.simulator_enabled, "llm": bool(s.anthropic_api_key)}


for r in (auth.router, users.router, fields.router, sensors.router, misc.router):
    app.include_router(r)
