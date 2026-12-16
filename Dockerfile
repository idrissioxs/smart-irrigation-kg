# Smart Irrigation KG — single container (web + API) for one-service hosting such as Render.
# The site (Next.js) listens on $PORT; the API (FastAPI) runs inside the container on 127.0.0.1:8000
# and is reached only through the site's /api proxy.
# For a VPS with separate containers use docker-compose.yml instead.

# ---- 1. build the web app ----
FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ENV BACKEND_URL=http://127.0.0.1:8000 \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---- 2. runtime: Python API + Node for the web server ----
FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1

COPY --from=web /usr/local/bin/node /usr/local/bin/node

WORKDIR /app
COPY backend/requirements.txt ./api/requirements.txt
RUN pip install -r api/requirements.txt

COPY backend/alembic.ini ./api/alembic.ini
COPY backend/alembic ./api/alembic
COPY backend/app ./api/app

COPY --from=web /web/.next/standalone ./web/
COPY --from=web /web/.next/static ./web/.next/static
COPY --from=web /web/public ./web/public

COPY deploy/start.sh /app/start.sh
RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh \
    && useradd --create-home --uid 10001 sikg && chown -R sikg /app
USER sikg

EXPOSE 3000
CMD ["/app/start.sh"]
