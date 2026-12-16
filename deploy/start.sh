#!/bin/bash
# Starts the API (internal) and the website (public $PORT) in one container.
# If either process stops, the container exits so the host restarts it.
set -u

API_PORT=8000
WEB_PORT="${PORT:-3000}"

cd /app/api
uvicorn app.main:app --host 127.0.0.1 --port "$API_PORT" --workers 1 \
  --proxy-headers --forwarded-allow-ips "*" &

cd /app/web
PORT="$WEB_PORT" HOSTNAME=0.0.0.0 node server.js &

wait -n
status=$?
echo "A process exited with status $status; stopping container." >&2
exit "$status"
