# Pré-requisitos das ferramentas do Balcão: Node.js e dependências npm instaladas pelos lockfiles.
# Carregado por scripts/gates.sh e .githooks/pre-commit (e pelo scripts/up.sh na instalação).

balcao_require_node() {
  if ! command -v node >/dev/null 2>&1; then
    echo "erro: Node.js não encontrado no PATH. Instale o Node.js LTS (22 ou superior)." >&2
    return 2
  fi
}

# Instala só o que falta ou está desatualizado, sempre com npm ci (respeita os lockfiles), e gera o Prisma Client se faltar.
# Uso: balcao_ensure_deps <raiz do repositório>
balcao_ensure_deps() {
  local root=$1 dir
  for dir in . api web; do
    # Instala se não há node_modules ou se o lockfile mudou depois da última instalação (ex.: git pull).
    if [ ! -d "$root/$dir/node_modules" ] || [ "$root/$dir/package-lock.json" -nt "$root/$dir/node_modules/.package-lock.json" ]; then
      echo "Instalando dependências em $dir (npm ci)..."
      (cd "$root/$dir" && npm ci --no-audit --no-fund --no-update-notifier --loglevel=error) || {
        echo "erro: npm ci falhou em $dir" >&2
        return 2
      }
    fi
  done

  # Os tipos do Prisma Client são gerados, não versionados; sem eles o G1 da API acusaria erros falsos.
  # Algumas versões do npm bloqueiam o postinstall que faria isso, então geramos aqui se faltar.
  if [ ! -f "$root/api/node_modules/.prisma/client/index.d.ts" ]; then
    echo "Gerando o Prisma Client..."
    (cd "$root/api" && npx --no-install prisma generate >/dev/null) || {
      echo "erro: prisma generate falhou" >&2
      return 2
    }
  fi
}
