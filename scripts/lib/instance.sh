# Identidade e estado da instância (cópia/worktree) do Balcão.
# Carregado por scripts/up.sh e scripts/down.sh com:  . "$(dirname "$0")/lib/instance.sh"
# Compatível com bash 3.2 (macOS) e Linux. Depende só de git, ps, kill e, opcionalmente, docker.

BALCAO_LIB_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
BALCAO_ROOT=$(git -C "$BALCAO_LIB_DIR" rev-parse --show-toplevel 2>/dev/null) || {
  echo "erro: scripts/ precisa estar dentro de um repositório git" >&2
  exit 2
}
BALCAO_ROOT=$(cd "$BALCAO_ROOT" && pwd -P)

# ID estável por cópia: nome da pasta + hash do caminho absoluto.
# Duas worktrees têm caminhos diferentes, logo IDs diferentes; a mesma pasta sempre gera o mesmo ID.
balcao__slug=$(basename "$BALCAO_ROOT" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9\n' '-' | sed -e 's/--*/-/g' -e 's/^-//' -e 's/-$//' | cut -c1-24)
balcao__hash=$(printf '%s' "$BALCAO_ROOT" | git hash-object --stdin | cut -c1-6)
BALCAO_ID="${balcao__slug:-copia}-${balcao__hash}"

BALCAO_STATE_DIR="$BALCAO_ROOT/.balcao"
BALCAO_PID_DIR="$BALCAO_STATE_DIR/pids"
BALCAO_LOG_DIR="$BALCAO_STATE_DIR/logs"
BALCAO_UPLOAD_DIR="$BALCAO_STATE_DIR/uploads"
BALCAO_INSTANCE_FILE="$BALCAO_STATE_DIR/instance.env"
BALCAO_COMPOSE_PROJECT="balcao-$BALCAO_ID"

# Ordem de encerramento: front, worker, API (o inverso da subida).
BALCAO_SERVICES="web worker api"

# Tempo (s) entre o SIGTERM e o SIGKILL no grupo de um serviço.
BALCAO_STOP_TIMEOUT=${BALCAO_STOP_TIMEOUT:-10}

balcao_pidfile() { printf '%s/%s.pid\n' "$BALCAO_PID_DIR" "$1"; }

# Hora de início do processo, usada para distinguir o nosso processo de outro que herdou o mesmo PID.
#
# No Linux usa o starttime de /proc/<pid>/stat (ticks desde o boot): não muda quando o relógio é
# ajustado. O lstart do ps é recalculado a partir da hora do boot, então um ajuste de relógio (ex.: o
# WSL sincronizando a hora depois de suspender) muda o valor e faria o down.sh achar que o PID é de
# outro processo. No macOS, sem /proc, fica o lstart.
balcao_proc_started() {
  local stat
  if [ -d /proc/self ]; then
    stat=$(cat "/proc/$1/stat" 2>/dev/null) || return 0
    # O 2º campo (nome) pode ter espaços e parênteses: corta até o último ") ". Depois dele vem o
    # 3º campo; o starttime é o 22º, ou seja, o 20º do que sobra.
    stat=${stat##*) }
    echo "boot+$(echo "$stat" | cut -d' ' -f20)"
  else
    ps -o lstart= -p "$1" 2>/dev/null | sed -e 's/^ *//' -e 's/ *$//'
  fi
}

balcao_group_alive() { kill -0 -- "-$1" 2>/dev/null; }

# Roda um comando com limite de tempo (em bash puro: o macOS não traz o comando `timeout`).
# Retorna o código do comando, ou 124 se o limite estourar. Uso: balcao_timeout <segundos> <comando> [args...]
balcao_timeout() {
  local secs=$1 pid watcher rc
  shift
  "$@" &
  pid=$!
  ( sleep "$secs" && touch "${TMPDIR:-/tmp}/balcao-timeout.$pid" && kill -TERM "$pid" 2>/dev/null ) &
  watcher=$!
  wait "$pid"
  rc=$?
  kill "$watcher" 2>/dev/null
  wait "$watcher" 2>/dev/null
  if [ -e "${TMPDIR:-/tmp}/balcao-timeout.$pid" ]; then
    rm -f "${TMPDIR:-/tmp}/balcao-timeout.$pid"
    return 124
  fi
  return "$rc"
}

# O Docker às vezes fica de pé sem responder (ex.: Docker Desktop travado); sem limite, o docker info
# esperaria para sempre e a subida ficaria parada sem nenhuma mensagem.
BALCAO_DOCKER_TIMEOUT=${BALCAO_DOCKER_TIMEOUT:-20}
balcao_docker_ok() { balcao_timeout "$BALCAO_DOCKER_TIMEOUT" docker info >/dev/null 2>&1; }

# Inicia um serviço no seu próprio grupo de processos e grava o arquivo de PID.
# Uso: balcao_proc_start <nome> <log> <comando> [args...]
# Com job control (set -m), o job em segundo plano vira líder de um grupo novo (PGID = PID),
# então o down encerra o serviço e todos os filhos dele (tsx watch, esbuild, vite) sem tocar em mais nada.
balcao_proc_start() {
  local name=$1 log=$2 pid started
  shift 2
  mkdir -p "$BALCAO_PID_DIR" "$(dirname "$log")"
  set -m
  # nohup: o serviço continua no ar quando o terminal que rodou o up.sh é fechado.
  nohup "$@" >>"$log" 2>&1 </dev/null &
  pid=$!
  set +m
  started=$(balcao_proc_started "$pid")
  {
    echo "pid=$pid"
    echo "started=$started"
    echo "instance=$BALCAO_ID"
    echo "cmd=$*"
  } >"$(balcao_pidfile "$name")"
  echo "$pid"
}

# Lê um campo (chave=valor) de um arquivo de PID.
balcao_pidfile_get() { grep -E "^$2=" "$1" 2>/dev/null | head -1 | cut -d= -f2-; }

# Diz se o serviço registrado está vivo e é nosso (mesmo PID e mesma hora de início).
# Imprime o PID e retorna 0 se estiver rodando. Uso: balcao_proc_running <nome>
balcao_proc_running() {
  local file pid started now
  file=$(balcao_pidfile "$1")
  [ -f "$file" ] || return 1
  pid=$(balcao_pidfile_get "$file" pid)
  started=$(balcao_pidfile_get "$file" started)
  case "$pid" in '' | *[!0-9]*) return 1 ;; esac
  [ "$pid" -gt 1 ] || return 1
  now=$(balcao_proc_started "$pid")
  [ -n "$now" ] && [ "$now" = "$started" ] || return 1
  echo "$pid"
}
