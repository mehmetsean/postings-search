#!/bin/sh
set -eu
if docker compose version >/dev/null 2>&1; then
  compose="docker compose"
else
  compose="docker-compose"
fi
case "${1:-}" in
  up) $compose up -d --wait ;;
  down) $compose down ;;
  *) echo "Usage: scripts/services.sh up|down" >&2; exit 2 ;;
esac
