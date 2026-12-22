#!/usr/bin/env bash
# Gates do Balcão: G1 a G10 e as regras próprias G11 e G12, num único comando.
#   bash scripts/gates.sh            roda todos
#   bash scripts/gates.sh G1 G2      roda só os gates citados
# Termina com uma linha por violação ("<ID> <arquivo> [detalhe]") e sai com 1 se alguma regra falhar.
set -u

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT" || exit 2
. "$ROOT/scripts/lib/deps.sh"

balcao_require_node || exit 2
balcao_ensure_deps "$ROOT" || exit 2

exec node scripts/gates/run.mjs "$@"
