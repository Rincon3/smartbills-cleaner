# Requiere dc (Compose), verify (prueba funcional), project y sha.
snapshot(){
  local service img
  for service in backend frontend; do
    img="$project-$service"
    docker tag "$(docker inspect -f '{{.Image}}' "$img-1")" "$img:before-$sha" || return 1
  done
}

activate(){
  local service
  for service in backend frontend; do
    docker tag "$project-$service:$1" "$project-$service:latest" || return 1
  done
  dc up -d --no-build --no-deps --force-recreate --wait --wait-timeout 170 backend frontend
}

restored(){
  local service img
  for service in backend frontend; do
    img="$project-$service"
    [[ "$(docker inspect -f '{{.State.Health.Status}}' "$img-1")" == healthy ]] || return 1
    [[ "$(docker inspect -f '{{.Image}}' "$img-1")" == "$(docker image inspect -f '{{.Id}}' "$img:before-$sha")" ]] || return 1
  done
}

activate_checked(){
  if activate "$sha" && verify; then return 0; fi
  echo 'Fallo de activación. Restaurando imágenes anteriores' >&2
  if activate "before-$sha" && restored; then
    echo 'Rollback confirmado por salud e ID de ambas imágenes' >&2
    return 1
  fi
  echo 'ERROR: recuperación incompleta, se requiere intervención' >&2
  return 2
}
