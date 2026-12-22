#!/usr/bin/env bash
# Sobe a instância do Balcão desta cópia (worktree): Postgres próprio, migrations, seed, API, worker e front.
#
# Cada cópia tem o seu ID (scripts/lib/instance.sh), as suas portas, o seu banco (projeto compose
# balcao-<id>, volume próprio) e a sua pasta de anexos, tudo registrado em .balcao/ desta pasta.
# Pode rodar quantas vezes quiser: reaproveita portas, banco e serviços que já estão no ar.
# Derrubar: ./scripts/down.sh
set -eu

. "$(cd "$(dirname "$0")" && pwd)/lib/instance.sh"
. "$BALCAO_LIB_DIR/deps.sh"
cd "$BALCAO_ROOT"

# Faixas de porta por serviço; o slot (0 a 99) vem do ID da cópia, então cada cópia tende a cair
# sempre nas mesmas portas. A porta 3000 fica fora de propósito (é de outro sistema da empresa).
API_PORT_BASE=4100
WEB_PORT_BASE=5200
DB_PORT_BASE=5500
BALCAO_UP_TIMEOUT=${BALCAO_UP_TIMEOUT:-90}

SETUP_LOG="$BALCAO_LOG_DIR/setup.log"

fail() {
  echo "erro: $*" >&2
  exit 1
}

# ---------- pré-requisitos ----------

balcao_require_node || exit 2
node_major=$(node -p 'process.versions.node.split(".")[0]')
[ "$node_major" -ge 22 ] || fail "Node.js $node_major encontrado; o Balcão precisa do 22 ou superior."
command -v docker >/dev/null 2>&1 || fail "docker não encontrado no PATH."
balcao_docker_ok || fail "o Docker não responde (esperei ${BALCAO_DOCKER_TIMEOUT}s). Abra ou reinicie o Docker e tente de novo."
docker compose version >/dev/null 2>&1 || fail "o plugin 'docker compose' (v2) não está instalado."

mkdir -p "$BALCAO_PID_DIR" "$BALCAO_LOG_DIR" "$BALCAO_UPLOAD_DIR"

# Impede duas subidas simultâneas da mesma cópia.
LOCK_DIR="$BALCAO_STATE_DIR/up.lock"
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  other=$(cat "$LOCK_DIR/pid" 2>/dev/null || true)
  if [ -n "$other" ] && kill -0 "$other" 2>/dev/null; then
    fail "outra execução do up.sh desta cópia está em andamento (PID $other)."
  fi
  rm -rf "$LOCK_DIR"
  mkdir "$LOCK_DIR"
fi
echo $$ >"$LOCK_DIR/pid"
trap 'rm -rf "$LOCK_DIR"' EXIT

echo "Subindo a cópia $BALCAO_ID"
echo "  pasta: $BALCAO_ROOT"

# ---------- hook de pre-commit ----------

# core.hooksPath relativo é resolvido a partir da raiz da worktree em que o git roda o hook, então
# cada clone/worktree executa o .githooks/ da própria cópia, mesmo com o config compartilhado.
install_hooks() {
  local atual
  atual=$(git config --get core.hooksPath || true)
  if [ "$atual" != ".githooks" ]; then
    [ -n "$atual" ] && echo "  aviso: core.hooksPath era '$atual'; trocado por .githooks"
    git config core.hooksPath .githooks
  fi
  # O git ignora hook sem bit de execução (ex.: clone feito em sistema de arquivos sem esse bit).
  chmod +x "$BALCAO_ROOT"/.githooks/*
  echo "  hook:  pre-commit ativo (core.hooksPath=.githooks)"
}
install_hooks

# ---------- portas ----------

# Retorna 0 se a porta está ocupada: algo responde nela ou não dá para escutar nela.
port_busy() {
  node -e '
    const net = require("net"); const port = Number(process.argv[1]);
    const busy = () => process.exit(0), free = () => process.exit(1);
    const probe = net.connect(port, "localhost");
    probe.once("connect", () => { probe.destroy(); busy() });
    probe.once("error", () => {
      const srv = net.createServer();
      srv.once("error", busy);
      srv.listen(port, () => srv.close(free));
    });' "$1"
}

SLOT=$(($(printf '%d' "0x$balcao__hash") % 100))
TAKEN=""

# Uso: pick_port <base> <porta salva> <1 se o nosso serviço já usa a porta salva>
pick_port() {
  local base=$1 saved=$2 ours=$3 i port
  if [ -n "$saved" ] && { [ "$ours" = 1 ] || ! port_busy "$saved"; }; then
    echo "$saved"
    return
  fi
  for i in $(seq 0 99); do
    port=$((base + (SLOT + i) % 100))
    case " $TAKEN " in *" $port "*) continue ;; esac
    if ! port_busy "$port"; then
      echo "$port"
      return
    fi
  done
  fail "nenhuma porta livre entre $base e $((base + 99))."
}

BALCAO_API_PORT="" BALCAO_WEB_PORT="" BALCAO_DB_PORT=""
# shellcheck disable=SC1090
[ -f "$BALCAO_INSTANCE_FILE" ] && . "$BALCAO_INSTANCE_FILE"

db_running=0
[ -n "$(docker ps -q --filter "label=com.docker.compose.project=$BALCAO_COMPOSE_PROJECT")" ] && db_running=1
api_running=0 && balcao_proc_running api >/dev/null && api_running=1
web_running=0 && balcao_proc_running web >/dev/null && web_running=1

BALCAO_DB_PORT=$(pick_port $DB_PORT_BASE "$BALCAO_DB_PORT" $db_running)
TAKEN="$TAKEN $BALCAO_DB_PORT"
BALCAO_API_PORT=$(pick_port $API_PORT_BASE "$BALCAO_API_PORT" $api_running)
TAKEN="$TAKEN $BALCAO_API_PORT"
BALCAO_WEB_PORT=$(pick_port $WEB_PORT_BASE "$BALCAO_WEB_PORT" $web_running)

BALCAO_DB_NAME="balcao_$(echo "$BALCAO_ID" | tr '-' '_')"
API_URL="http://localhost:$BALCAO_API_PORT"
WEB_URL="http://localhost:$BALCAO_WEB_PORT"
DATABASE_URL="postgresql://balcao:balcao@localhost:$BALCAO_DB_PORT/$BALCAO_DB_NAME"

# Configuração desta cópia. Fica só em .balcao/ (nunca sobrescreve o api/.env nem o de outra cópia).
cat >"$BALCAO_INSTANCE_FILE" <<EOF
# Gerado por scripts/up.sh. Configuração da cópia $BALCAO_ID.
BALCAO_ID=$BALCAO_ID
BALCAO_COMPOSE_PROJECT=$BALCAO_COMPOSE_PROJECT
BALCAO_API_PORT=$BALCAO_API_PORT
BALCAO_WEB_PORT=$BALCAO_WEB_PORT
BALCAO_DB_PORT=$BALCAO_DB_PORT
BALCAO_DB_NAME=$BALCAO_DB_NAME
API_URL=$API_URL
WEB_URL=$WEB_URL
DATABASE_URL=$DATABASE_URL
UPLOAD_DIR=$BALCAO_UPLOAD_DIR
EOF

# ---------- banco ----------

echo "  banco: subindo o Postgres ($BALCAO_COMPOSE_PROJECT, porta $BALCAO_DB_PORT)..."
if ! BALCAO_DB_PORT=$BALCAO_DB_PORT BALCAO_DB_NAME=$BALCAO_DB_NAME \
  docker compose -p "$BALCAO_COMPOSE_PROJECT" -f "$BALCAO_ROOT/docker-compose.yml" up -d --wait db >>"$SETUP_LOG" 2>&1; then
  tail -n 20 "$SETUP_LOG" >&2
  fail "o Postgres não ficou saudável (log completo em $SETUP_LOG)."
fi

# ---------- dependências, migrations e seed ----------

balcao_ensure_deps "$BALCAO_ROOT" || exit 2

export DATABASE_URL
echo "  banco: aplicando migrations..."
if ! (cd api && node_modules/.bin/prisma migrate deploy) >>"$SETUP_LOG" 2>&1; then
  tail -n 20 "$SETUP_LOG" >&2
  fail "as migrations falharam (log completo em $SETUP_LOG)."
fi
echo "  banco: rodando a seed..."
if ! seed_out=$(cd api && node_modules/.bin/tsx prisma/seed.ts 2>&1); then
  echo "$seed_out" >&2
  fail "a seed falhou."
fi
echo "$seed_out" | sed 's/^/         /'

# ---------- serviços ----------

# Um api/.env da própria cópia (ex.: AI_MODE, OPENAI_API_KEY) é respeitado; as variáveis da
# instância, passadas pelo ambiente, têm prioridade sobre ele.
ENV_FILE_FLAG=""
[ -f api/.env ] && ENV_FILE_FLAG="--env-file=.env"

STATUS=""
note() { STATUS="$STATUS$(printf '    %-7s %s' "$1" "$2")"$'\n'; }

start_api() {
  (cd api && balcao_proc_start api "$BALCAO_LOG_DIR/api.log" env \
    DATABASE_URL="$DATABASE_URL" PORT="$BALCAO_API_PORT" UPLOAD_DIR="$BALCAO_UPLOAD_DIR" \
    CORS_ORIGIN="$WEB_URL" API_PUBLIC_URL="$API_URL" \
    node_modules/.bin/tsx watch $ENV_FILE_FLAG src/main.ts >/dev/null)
}
start_worker() {
  (cd api && balcao_proc_start worker "$BALCAO_LOG_DIR/worker.log" env \
    DATABASE_URL="$DATABASE_URL" UPLOAD_DIR="$BALCAO_UPLOAD_DIR" \
    node_modules/.bin/tsx $ENV_FILE_FLAG src/jobs/triage-worker.ts >/dev/null)
}
start_web() {
  (cd web && balcao_proc_start web "$BALCAO_LOG_DIR/web.log" env \
    VITE_API_URL="$API_URL" \
    node_modules/.bin/vite --port "$BALCAO_WEB_PORT" --strictPort >/dev/null)
}

# Espera até a URL responder com o status esperado ou o processo morrer.
# Uso: wait_ready <serviço> <url|-> <regex do status>
wait_ready() {
  local name=$1 url=$2 want=$3 waited=0
  while [ "$waited" -lt "$((BALCAO_UP_TIMEOUT * 2))" ]; do
    if ! balcao_proc_running "$name" >/dev/null && ! balcao_group_alive "$(balcao_pidfile_get "$(balcao_pidfile "$name")" pid)"; then
      echo "  $name saiu durante a subida. Últimas linhas de $BALCAO_LOG_DIR/$name.log:" >&2
      tail -n 20 "$BALCAO_LOG_DIR/$name.log" >&2
      return 1
    fi
    if [ "$url" = "-" ]; then
      grep -q "worker de triagem rodando" "$BALCAO_LOG_DIR/$name.log" 2>/dev/null && return 0
    elif node -e 'fetch(process.argv[1]).then(r => process.exit(new RegExp(process.argv[2]).test(String(r.status)) ? 0 : 1), () => process.exit(1))' "$url" "$want"; then
      return 0
    fi
    sleep 0.5
    waited=$((waited + 1))
  done
  echo "  $name não respondeu em ${BALCAO_UP_TIMEOUT}s. Veja $BALCAO_LOG_DIR/$name.log" >&2
  return 1
}

# Ordem: API, worker, front. Serviço que já está no ar (mesmo PID e hora de início) não é duplicado.
FAILED=0
for svc in api worker web; do
  if pid=$(balcao_proc_running "$svc"); then
    note "$svc" "já estava rodando (PID $pid)"
    continue
  fi
  : >"$BALCAO_LOG_DIR/$svc.log"
  "start_$svc"
  case $svc in
    api) wait_ready api "$API_URL/api/health" '^200$' ;;
    worker) wait_ready worker - '' ;;
    web) wait_ready web "$WEB_URL/" '^[234]' ;;
  esac || {
    FAILED=1
    note "$svc" "FALHOU (log: $BALCAO_LOG_DIR/$svc.log)"
    break
  }
  note "$svc" "iniciado (PID $(balcao_pidfile_get "$(balcao_pidfile "$svc")" pid))"
done

echo ""
echo "Cópia $BALCAO_ID"
echo "  front    $WEB_URL"
echo "  api      $API_URL   (saúde: $API_URL/api/health)"
echo "  banco    $DATABASE_URL   (compose: $BALCAO_COMPOSE_PROJECT)"
echo "  anexos   $BALCAO_UPLOAD_DIR"
echo "  logs     $BALCAO_LOG_DIR/"
echo "  config   $BALCAO_INSTANCE_FILE"
echo "  processos:"
printf '%s' "$STATUS"
echo ""
echo "Contas: admin@balcao.dev / Admin@123, agente@balcao.dev / Agente@123, cliente@balcao.dev / Cliente@123"
echo "Caixa-preta: cd blackbox && API_URL=$API_URL npm test"
echo "Derrubar:    ./scripts/down.sh"

if [ "$FAILED" -ne 0 ]; then
  echo ""
  echo "A subida não terminou. Corrija o problema acima e rode ./scripts/up.sh de novo." >&2
  exit 1
fi
