#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source deploy/activation.sh
project="sbrollback$(openssl rand -hex 6)"
sha=trial
work=$(mktemp -d)
dc(){ docker compose -p "$project" -f "$work/compose.yml" "$@"; }
cleanup(){
  dc down -v >/dev/null 2>&1
  for s in backend frontend; do
    docker image rm "$project-$s:latest" "$project-$s:trial" "$project-$s:before-trial" >/dev/null 2>&1 || true
  done
  rm -rf "$work"
}
trap cleanup EXIT
echo "UTC $(date -u +%FT%TZ) project=$project"
cat > "$work/Dockerfile" <<'EOF'
FROM caddy:2.9-alpine
ARG RELEASE
RUN echo "$RELEASE" > /srv/version
ENTRYPOINT ["caddy", "file-server", "--root", "/srv", "--listen", ":8090"]
EOF
echo 'services:' > "$work/compose.yml"
for s in backend frontend; do
  cat >> "$work/compose.yml" <<EOF
  $s:
    image: $project-$s:latest
    network_mode: none
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:8090/version"]
      interval: 1s
      timeout: 2s
      retries: 10
EOF
  for tag in latest trial; do
    docker build -q --network none --build-arg RELEASE="$s-$tag" -t "$project-$s:$tag" "$work" >/dev/null
  done
done
probe(){
  local s value
  for s in backend frontend; do
    value=$(docker exec "$project-$s-1" wget -qO- http://127.0.0.1:8090/version) || return 1
    echo "$s HTTP $value $(docker inspect -f '{{.Image}}' "$project-$s-1")"
    [[ "$value" == "$s-$1" ]] || return 1
  done
}
verify(){
  probe trial || return 1
  seen=yes
  echo 'Fallo funcional inducido después de servir el candidato'
  return 1
}
seen=no
dc up -d --wait --wait-timeout 30
probe latest
snapshot
rc=0
activate_checked || rc=$?
[[ "$seen" == yes && "$rc" == 1 ]]
restored
probe latest
echo "PASS rollback rc=$rc"
