#!/usr/bin/env bash
# Derruba a instância do Balcão desta cópia (worktree): front, worker, API e o Postgres dela.
# Só encerra o que está registrado em .balcao/ desta pasta: nunca procura processos por porta ou por nome.
# Os dados (volume do banco e anexos) são preservados. Pode ser executado quantas vezes quiser.
set -u

. "$(cd "$(dirname "$0")" && pwd)/lib/instance.sh"

FAILED=0

say() { printf '  %-8s %s\n' "$1" "$2"; }

# Espera o grupo terminar por até $2 segundos.
wait_group_exit() {
  local pgid=$1 limit=$2 waited=0
  while balcao_group_alive "$pgid"; do
    [ "$waited" -ge "$((limit * 5))" ] && return 1
    sleep 0.2
    waited=$((waited + 1))
  done
  return 0
}

stop_service() {
  local name=$1 file pid started now pgid target note=""
  file=$(balcao_pidfile "$name")

  if [ ! -f "$file" ]; then
    say "$name" "não estava rodando (sem arquivo de PID)"
    return
  fi

  pid=$(balcao_pidfile_get "$file" pid)
  started=$(balcao_pidfile_get "$file" started)

  case "$pid" in
    '' | *[!0-9]*)
      say "$name" "arquivo de PID inválido; removido sem encerrar nada"
      rm -f "$file"
      return
      ;;
  esac
  if [ "$pid" -le 1 ]; then
    say "$name" "PID $pid inválido; removido sem encerrar nada"
    rm -f "$file"
    return
  fi

  now=$(balcao_proc_started "$pid")
  if [ -n "$now" ]; then
    # O PID existe. Só é nosso se a hora de início bate com a registrada na subida.
    if [ "$now" != "$started" ]; then
      say "$name" "PID $pid agora pertence a outro processo; nada encerrado, registro removido"
      rm -f "$file"
      return
    fi
    pgid=$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')
    if [ "$pgid" = "$pid" ]; then
      target="-$pid"
    else
      target="$pid"
      note=" (fora de grupo próprio: só o processo $pid)"
    fi
  elif balcao_group_alive "$pid"; then
    # O líder morreu, mas filhos do grupo continuam vivos (ex.: o node do tsx watch).
    # Enquanto houver membros, o sistema não reutiliza esse número como PGID, então o grupo é nosso.
    target="-$pid"
    note=" (o processo principal já tinha saído; restos do grupo encerrados)"
  else
    say "$name" "já estava encerrado (PID $pid não existe mais); registro removido"
    rm -f "$file"
    return
  fi

  kill -TERM -- "$target" 2>/dev/null
  if wait_group_exit "${target#-}" "$BALCAO_STOP_TIMEOUT"; then
    say "$name" "encerrado (PID $pid)$note"
  else
    kill -KILL -- "$target" 2>/dev/null
    if wait_group_exit "${target#-}" 3; then
      say "$name" "encerrado à força após ${BALCAO_STOP_TIMEOUT}s sem responder ao SIGTERM (PID $pid)$note"
    else
      say "$name" "FALHOU: o PID $pid continua vivo; o registro foi mantido"
      FAILED=1
      return
    fi
  fi
  rm -f "$file"
}

stop_database() {
  if ! command -v docker >/dev/null 2>&1; then
    say "postgres" "docker não encontrado; container não verificado"
    return
  fi
  if ! docker info >/dev/null 2>&1; then
    say "postgres" "Docker não responde; container não verificado"
    return
  fi
  # O filtro pelo rótulo do projeto compose garante que só o container desta cópia é tocado.
  local ids
  ids=$(docker ps -q --filter "label=com.docker.compose.project=$BALCAO_COMPOSE_PROJECT")
  if [ -z "$ids" ]; then
    say "postgres" "não estava rodando ($BALCAO_COMPOSE_PROJECT)"
    return
  fi
  # shellcheck disable=SC2086
  if docker stop $ids >/dev/null; then
    say "postgres" "parado ($BALCAO_COMPOSE_PROJECT); dados preservados no volume"
  else
    say "postgres" "FALHOU ao parar $BALCAO_COMPOSE_PROJECT"
    FAILED=1
  fi
}

echo "Derrubando a cópia $BALCAO_ID"
echo "  pasta:   $BALCAO_ROOT"

for svc in $BALCAO_SERVICES; do
  stop_service "$svc"
done

# Arquivos de PID de serviços fora da lista padrão (ex.: adicionados no futuro).
if [ -d "$BALCAO_PID_DIR" ]; then
  for f in "$BALCAO_PID_DIR"/*.pid; do
    [ -e "$f" ] || continue
    stop_service "$(basename "$f" .pid)"
  done
fi

stop_database

if [ "$FAILED" -ne 0 ]; then
  echo "Algo não foi encerrado. Veja as linhas FALHOU acima."
  exit 1
fi
echo "Pronto."
