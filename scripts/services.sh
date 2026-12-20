#!/bin/sh
set -eu
if docker compose version >/dev/null 2>&1; then
  compose="docker compose"
else
  compose="docker-compose"
fi

# A tag alone is not proof that the runner holds the required image. Only
# reuse the local set if every full reference resolves to its pinned digest.
all_cached() {
  images=$($compose config --images) || return 1
  [ -n "$images" ] || return 1
  while IFS= read -r image; do
    printf '%s\n' "$image" | grep -Eq '^[^@[:space:]-][^@[:space:]]*@sha256:[a-f0-9]{64}$' || return 1
    digests=$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$image" 2>/dev/null) || return 1
    printf '%s\n' "$digests" | grep -Eq "@${image##*@}$" || return 1
  done <<EOF
$images
EOF
}

case "${1:-}" in
  up) $compose up -d --wait ;;
  down) $compose down ;;
  pull) $compose pull ;;
  ensure)
    if all_cached; then
      echo "All pinned service images are present."
    else
      $compose pull
    fi ;;
  *) echo "Usage: scripts/services.sh up|down|pull|ensure" >&2; exit 2 ;;
esac
