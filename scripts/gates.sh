#!/usr/bin/env bash
# Gates do Balcão: G1 a G10 e as regras próprias G11 e G12, num único comando.
#   bash scripts/gates.sh            roda todos
#   bash scripts/gates.sh G1 G2      roda só os gates citados (usado pelo hook de pre-commit)
# Termina com uma linha por violação ("<ID> <arquivo> [detalhe]") e sai com 1 se alguma regra falhar.
set -u

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT" || exit 2

if ! command -v node >/dev/null 2>&1; then
  echo "erro: Node.js não encontrado no PATH. Instale o Node.js LTS (22 ou superior)." >&2
  exit 2
fi

# Dependências: instala só o que falta, sempre respeitando os lockfiles (npm ci).
for dir in . api web; do
  if [ ! -d "$dir/node_modules" ]; then
    echo "Instalando dependências em $dir (npm ci)..."
    (cd "$dir" && npm ci --no-audit --no-fund --loglevel=error) || {
      echo "erro: npm ci falhou em $dir" >&2
      exit 2
    }
  fi
done

# Os tipos do Prisma Client são gerados, não versionados; sem eles o G1 da API acusaria erros falsos.
# Algumas versões do npm bloqueiam o postinstall que faria isso, então geramos aqui se faltar.
if [ ! -f api/node_modules/.prisma/client/index.d.ts ]; then
  echo "Gerando o Prisma Client..."
  (cd api && npx --no-install prisma generate >/dev/null) || {
    echo "erro: prisma generate falhou" >&2
    exit 2
  }
fi

exec node scripts/gates/run.mjs "$@"
