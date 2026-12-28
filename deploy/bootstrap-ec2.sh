#!/usr/bin/env bash
# Requires a checkout already advanced to the approved main SHA by promote.py.
set -euo pipefail
cd /opt/smartbills
sha=${1:?SHA requerido}
mode=${2:-verify}
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$(git rev-parse HEAD)" == "$sha" ]]
[[ "$mode" == verify || "$mode" == publish ]]
git diff --quiet HEAD --
python3 deploy/verify.py
dc(){ docker compose -p smartbills-prod -f docker-compose.prod.yml "$@"; }
b=smartbills-prod-backend-1
f=smartbills-prod-frontend-1
backend(){ grep -E '  (apps/backend/|package(-lock)?\.json$)' deploy/runtime.sha256; }
local_match(){
  for c in "$b" "$f"; do
    [[ "$(docker inspect -f '{{.State.Health.Status}}' "$c")" == healthy ]] || return 1
  done
  backend | docker exec -i -w /app "$b" sha256sum -c - >/dev/null || return 1
  docker exec -i -w /usr/share/nginx/html "$f" sha256sum -c - < deploy/web.sha256 >/dev/null || return 1
}
verify(){
  local_match || return 1
  curl -fsS --max-time 15 --retry 3 https://3-143-33-168.sslip.io/api/health | grep -q '"ok"' || return 1
  while read -r hash path; do
    curl -fsS --max-time 20 -H 'Cache-Control: no-cache' "https://3-143-33-168.sslip.io/$path" |
      sha256sum | grep -q "^$hash " || return 1
  done < deploy/web.sha256
  echo "OK $sha backend=$(backend | wc -l) web=$(wc -l < deploy/web.sha256) HTTPS"
}
if local_match; then verify; echo 'Sin reinicios'; exit 0; fi
[[ "$mode" == publish ]] || exit 1
# Only deploy app changes. Schema, proxy and infrastructure changes need separate review.
test -s .env
grep '  apps/backend/prisma/' deploy/runtime.sha256 | docker exec -i -w /app "$b" sha256sum -c - >/dev/null
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cut -c67- deploy/runtime.sha256 | tar -cf - -T - | tar -xf - -C "$work"
(cd "$work" && sha256sum -c /opt/smartbills/deploy/runtime.sha256 >/dev/null)
for service in backend frontend; do
  img=smartbills-prod-$service
  docker tag "$(docker inspect -f '{{.Image}}' "$img-1")" "$img:before-$sha"
done
docker build -q -t "smartbills-prod-backend:$sha" -f "$work/apps/backend/Dockerfile" "$work"
docker build -q -t "smartbills-prod-frontend:$sha" --build-arg VITE_API_URL=/api -f "$work/apps/frontend/Dockerfile.prod" "$work"
backend | docker run --rm -i --network none -w /app --entrypoint sha256sum "smartbills-prod-backend:$sha" -c - >/dev/null
docker run --rm -i --network none -w /usr/share/nginx/html --entrypoint sha256sum "smartbills-prod-frontend:$sha" -c - < deploy/web.sha256 >/dev/null
activate(){
  for service in backend frontend; do
    docker tag "smartbills-prod-$service:$1" "smartbills-prod-$service:latest" || return 1
  done
  dc up -d --no-build --no-deps --force-recreate --wait --wait-timeout 170 backend frontend
}
if ! activate "$sha" || ! verify; then
  echo 'Fallo de activación. Restaurando imágenes anteriores' >&2
  activate "before-$sha"
  exit 1
fi
