#!/usr/bin/env bash
# Sobe a instância do Balcão desta worktree.
#
# Estado atual: ativa o hook de pre-commit versionado. A subida de banco, migrations, seed, API,
# worker e front entra neste mesmo script na etapa "comando de subida" do roteiro.
set -eu
. "$(dirname "$0")/lib/instance.sh"

# core.hooksPath relativo é resolvido a partir da raiz da worktree em que o git roda o hook, então
# cada clone/worktree executa o .githooks/ da própria cópia, mesmo com o config compartilhado.
balcao_install_hooks() {
  local atual
  atual=$(git -C "$BALCAO_ROOT" config --get core.hooksPath || true)
  if [ "$atual" != ".githooks" ]; then
    if [ -n "$atual" ]; then
      echo "aviso: core.hooksPath era '$atual'; trocado por .githooks"
    fi
    git -C "$BALCAO_ROOT" config core.hooksPath .githooks
  fi
  # O git ignora hook sem bit de execução (ex.: clone feito em sistema de arquivos sem esse bit).
  chmod +x "$BALCAO_ROOT"/.githooks/*
  echo "hook de pre-commit: ativo (core.hooksPath=.githooks)"
}

echo "Instância $BALCAO_ID ($BALCAO_ROOT)"
balcao_install_hooks
echo "Subida de banco, API, worker e front: ainda não implementada neste script (próxima etapa)."
