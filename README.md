# Balcão

Central de chamados. Clientes abrem chamados, um worker classifica cada um com IA (categoria e prioridade), atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma e o worker de triagem (`api/src/jobs/triage-worker.ts`).
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta da API. Eles são o contrato: rotas, payloads, status e códigos de erro não mudam.
- `scripts/`: o harness (subir, derrubar e gates). `AGENTS.md` é a porta de entrada para agentes de código.

O repositório tem um harness para várias cópias rodarem ao mesmo tempo (uma por worktree, cada uma com portas, banco, anexos e worker próprios), com gates que barram violações de arquitetura antes do commit.

## Como rodar

### Pré-requisitos

- Node.js 22 ou superior, nativo do sistema. No Windows, use o WSL com o Node instalado dentro dele: o `npm` do Windows chamado de dentro do WSL baixa binários de Windows (Prisma, esbuild) e quebra a execução.
- Docker com `docker compose` (v2) e o Docker rodando.
- git e bash (Linux ou macOS).

### Subir

```bash
./scripts/up.sh
```

Um comando prepara e sobe tudo desta cópia, nesta ordem:

1. ativa o hook de pre-commit (`git config core.hooksPath .githooks`);
2. escolhe as portas da cópia e grava em `.balcao/instance.env`;
3. sobe um Postgres só desta cópia e espera ele ficar saudável;
4. instala as dependências com `npm ci` onde faltam ou estão desatualizadas;
5. aplica as migrations e roda a seed;
6. inicia API, worker e front e espera cada um responder.

Ele pode rodar de novo a qualquer momento: reaproveita as portas, o banco e os serviços que já estão no ar, e a seed não duplica nada. No fim, mostra os dados da cópia:

```
Cópia mba-ia-desafio-harness-l-470410
  front    http://localhost:5296
  api      http://localhost:4197   (saúde: http://localhost:4197/api/health)
  banco    postgresql://balcao:balcao@localhost:5596/balcao_mba_ia_desafio_harness_l_470410   (compose: balcao-mba-ia-desafio-harness-l-470410)
  anexos   /caminho/da/copia/.balcao/uploads
  logs     /caminho/da/copia/.balcao/logs/
  config   /caminho/da/copia/.balcao/instance.env
  processos:
    api     iniciado (PID 3942)
    worker  iniciado (PID 4797)
    web     iniciado (PID 5300)

Contas: admin@balcao.dev / Admin@123, agente@balcao.dev / Agente@123, cliente@balcao.dev / Cliente@123
Caixa-preta: cd blackbox && API_URL=http://localhost:4197 npm test
Derrubar:    ./scripts/down.sh
```

As portas variam de cópia para cópia. Abra o front pelo endereço exato que aparece (com `localhost`), porque o CORS da API aceita só essa origem. Na segunda execução, os serviços aparecem como `já estava rodando`.

Configuração opcional: um `api/.env` da cópia (modelo em `api/.env.example`) é lido pela API e pelo worker, por exemplo para `AI_MODE=openai` e `OPENAI_API_KEY`. Sem ele, a triagem usa o modo fake, por palavras-chave. Porta, banco, anexos e CORS vêm sempre da instância e têm prioridade sobre o `.env`.

### Derrubar

```bash
./scripts/down.sh
```

Encerra front, worker e API desta cópia e para o Postgres dela. Só toca no que esta pasta registrou em `.balcao/`: nunca procura processos por porta ou por nome, então outras cópias seguem no ar. Os dados (volume do banco e anexos) são preservados. Pode rodar mais de uma vez.

### Duas cópias ao mesmo tempo

```bash
git worktree add ../balcao-copia-b
cd ../balcao-copia-b
./scripts/up.sh
```

A segunda cópia recebe outras portas, outro banco e outra pasta de anexos, e o worker dela só triagem chamados do banco dela. Cada uma é derrubada com o `./scripts/down.sh` da própria pasta. Para apagar de vez uma cópia e os dados dela:

```bash
./scripts/down.sh
docker compose -p balcao-<id> -f docker-compose.yml down -v   # o nome aparece em "compose:" na subida
cd ../<cópia principal> && git worktree remove ../balcao-copia-b
```

### Gates e hook

```bash
bash scripts/gates.sh            # todas as regras (G1 a G12)
bash scripts/gates.sh G4 G6      # só as regras citadas
npm run gates                    # o mesmo que o primeiro
```

O comando roda todas as verificações, mesmo quando uma falha, e termina com uma linha por violação, no formato `<ID> <arquivo> [detalhe]`. Sai com código 1 se alguma regra falhar. Leva cerca de 30 segundos.

O hook de pre-commit (`.githooks/pre-commit`) roda `G1 G2 G5 G12`: verificação de tipos e lint de `api/` e `web/`. Ele verifica o conteúdo que vai no commit, não a pasta de trabalho, e bloqueia o commit se algo falhar. Corrija, rode `git add` e tente de novo.

### Testes

```bash
cd api && npm test                 # unitários (api/src/**/*.test.ts), sem banco
cd blackbox && API_URL=<api da cópia> npm test   # caixa-preta, com a cópia no ar
```

Integração (`api/test/integration/`): usa um banco `balcao_test` separado. Com a cópia no ar, crie e migre esse banco uma vez, dentro do Postgres da própria cópia (os valores estão em `.balcao/instance.env`):

```bash
. .balcao/instance.env
docker compose -p "$BALCAO_COMPOSE_PROJECT" -f docker-compose.yml exec -T db psql -U balcao -d "$BALCAO_DB_NAME" -c "CREATE DATABASE balcao_test"
export DATABASE_URL_TEST="postgresql://balcao:balcao@localhost:$BALCAO_DB_PORT/balcao_test"
cd api && DATABASE_URL="$DATABASE_URL_TEST" npx prisma migrate deploy && npm run test:integration
```

### Problemas comuns

- **`Node.js não encontrado` ou `Node.js 18 encontrado`**: instale o Node 22 ou superior no sistema (no Windows, dentro do WSL).
- **`o Docker não responde`**: abra o Docker e rode a subida de novo. No WSL, ative a integração da distro nas configurações do Docker Desktop.
- **Algum serviço não sobe**: a subida mostra o fim do log e para. Os logs completos ficam em `.balcao/logs/` (`api.log`, `worker.log`, `web.log` e `setup.log`, que tem banco, migrations e npm).
- **Porta ocupada por outro programa**: não precisa fazer nada. A subida pula para a próxima porta livre da faixa e o front acompanha.
- **Chamado parado em "Em triagem"**: o worker caiu. Veja `.balcao/logs/worker.log` e rode `./scripts/up.sh`, que sobe só o que está fora do ar.
- **Erro de CORS no navegador**: abra o front pelo endereço que a subida mostrou, com `localhost` e não `127.0.0.1`.

## Contas da seed

| Perfil | E-mail | Senha |
|---|---|---|
| Admin | `admin@balcao.dev` | `Admin@123` |
| Atendente | `agente@balcao.dev` | `Agente@123` |
| Cliente | `cliente@balcao.dev` | `Cliente@123` |

A seed (`api/prisma/seed.ts`) roda em toda subida. As contas são gravadas por `upsert` pelo e-mail, sempre com estes dados de acesso. Os três chamados de exemplo só são criados se o cliente ainda não tiver um chamado com o mesmo título.

## Gates

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` nos dois projetos |
| G2 | Lint sem erro nem aviso: variável ou import sem uso, `any` explícito | ESLint + typescript-eslint (`eslint.config.mjs`) |
| G3 | Testes unitários da API passam | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem `repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`) |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | ESLint `no-restricted-syntax` |
| G6 | `api/src/services/` não importa `express`, `multer` nem `http/`, nem só como tipo | dependency-cruiser |
| G7 | `openai` só em `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` não importa `api/`, nem só como tipo | dependency-cruiser |
| G9 | Sem import circular em `api/src/` e `web/src/` | dependency-cruiser |
| G10 | Sem arquivo, export (inclusive de tipo) ou dependência sem uso | knip (`knip.json`) |
| G11 | `@prisma/client` só em `api/src/repositories/` | dependency-cruiser |
| G12 | `localhost`, `127.0.0.1`, `0.0.0.0`, `/tmp` ou porta literal no `listen` só em `config/` | ESLint `no-restricted-syntax` |

Detalhes que importam:
- O dependency-cruiser roda com `tsPreCompilationDeps: true`, que faz ele enxergar `import type`. É isso que cobre os imports só de tipo de G6 e G8.
- Supressões não funcionam: o ESLint roda com `noInlineConfig`, `ban-ts-comment` acusa `@ts-ignore` e similares, e os gates contam como violação os itens que o knip esconderia (`@public`, `@beta`, arquivo de supressões).
- Nenhum arquivo de `api/src/` ou `web/src/` fica fora das ferramentas, além das exceções que definem a própria regra (`config/` na G5 e na G12).

**Regras próprias (G11 e G12).** A motivação está em [docs/regras-proprias.md](docs/regras-proprias.md):
- **G11** protege a fronteira do banco: antes, o worker abria a própria conexão Prisma por fora dos repositórios.
- **G12** impede o endereço fixo que travava duas cópias: CORS preso em `localhost:5173`, URL da API repetida no front, anexos em `/tmp`.

Cada uma tem dois exemplos de violação em `kit-gates/violacoes/G11-*` e `G12-*`. Para aplicar e reverter os exemplos automaticamente, com o `git status` limpo:

```bash
bash kit-gates/verificar.sh . "bash scripts/gates.sh" G11
bash kit-gates/verificar.sh . "bash scripts/gates.sh" G12
```

O kit copia cada exemplo para dentro de `api/src` ou `web/src`, roda os gates, confere a linha com o ID e o arquivo e desfaz tudo. Para fazer à mão: copie o arquivo `.modelo` para o caminho que ele espelha (sem o `.modelo`), rode `bash scripts/gates.sh`, veja a linha `G11` ou `G12` e apague o arquivo. Sem argumento de regra, o mesmo comando roda o kit inteiro (G1 a G12). Mais detalhes em [kit-gates/README.md](kit-gates/README.md).

## Decisões

### Isolamento das cópias

- **Identidade:** cada cópia tem um ID estável formado pelo nome da pasta e um hash do caminho absoluto (`scripts/lib/instance.sh`). A mesma pasta sempre gera o mesmo ID, e duas worktrees nunca compartilham um.
- **Estado em `.balcao/`:** fica dentro da própria cópia e está no `.gitignore`. Guarda a configuração (`instance.env`), os PIDs, os logs e os anexos (`uploads/`). Nada é compartilhado entre cópias, e o `api/.env` nunca é reescrito.
- **Banco:** um Postgres por cópia, num projeto compose próprio (`balcao-<id>`), com volume, porta e banco (`balcao_<id>`) próprios. Escolhemos isso em vez de vários bancos num Postgres só porque derrubar uma cópia não afeta outra, e o `docker-compose.yml` continua o mesmo, só parametrizado.
- **Portas:**
  - cada serviço tem uma faixa: API a partir de 4100, front a partir de 5200, Postgres a partir de 5500;
  - a posição dentro da faixa vem do ID, para cada cópia cair sempre nas mesmas portas;
  - porta ocupada é pulada, e a escolhida fica gravada e é reaproveitada;
  - a 3000 fica fora das faixas, porque é de outro sistema da empresa.
- **Configuração:** a configuração da instância chega a cada processo por variável de ambiente. A API escuta na porta dela, com o CORS liberado só para o front dela e os anexos na pasta dela. O worker usa o banco dela. O Vite usa a porta dela e embute a URL da API dela (`VITE_API_URL`). Os padrões de `api/src/config/app.ts` e `web/src/config/env.ts` são os mesmos de antes.
- **Processos:**
  - cada serviço nasce num grupo de processos próprio, com `set -m` e `nohup`;
  - o arquivo de PID guarda o PID e o instante de início, que no Linux é o `starttime` de `/proc`;
  - o `down.sh` só encerra um PID se o instante bater, então um PID reaproveitado pelo sistema não é morto por engano;
  - o grupo inteiro é encerrado (TERM, depois KILL), levando junto os filhos do `tsx watch` e do Vite.

### Correções das violações que já existiam

Cada gate foi corrigido na causa, sem supressão e sem excluir arquivo das ferramentas, e a caixa-preta passou com 51/51 depois de cada etapa:

- **G6:** os serviços lançavam o `HttpError` da camada HTTP e recebiam o tipo de arquivo do multer. Agora lançam `AppError` (`api/src/domain/errors.ts`), que o `errorHandler` traduz para o mesmo `{"error","message"}`. O upload recebe um tipo próprio.
- **G4:**
  - rotas e app viraram fábricas (`createApp`, `createXRoutes`) que recebem os serviços prontos;
  - `api/src/main.ts` virou a raiz de composição;
  - stats e health ganharam serviço e repositório próprios.
- **G5 e G7:**
  - toda leitura de ambiente foi para `api/src/config/app.ts` e `web/src/config/env.ts`;
  - a rota de sugestão de resposta deixou de chamar a OpenAI direto e passou a usar `api/src/integrations/ai-client.ts`.
- **G8 e G9:**
  - o front ganhou os próprios tipos em `web/src/api/tickets.ts`;
  - `formatTicketRef` foi para `api/src/domain/ticket.ts`, desfazendo o ciclo entre `ticket-service` e `notification-service`.
- **G2:**
  - o `req.user` ganhou tipo (`api/src/http/request-user.d.ts` e o helper `currentUser`), o que eliminou os `any` que se espalhavam pelas rotas;
  - os repositórios passaram a devolver tipos do domínio.
- **G10:**
  - removidos `api/src/utils/legacy-sla.ts`, `formatCurrency` e as dependências não usadas `lodash` (API) e `axios` (front);
  - exports usados só no próprio arquivo deixaram de ser exportados.
- **G11 e G12:**
  - o worker passou a usar o `ticketRepository`;
  - a origem do CORS e a URL do log de subida passaram a vir da configuração.
- **Seed:** passou a ser idempotente para rodar em toda subida, com as mesmas contas e os mesmos chamados de exemplo.

### Documentação para agentes

- **`CLAUDE.md` antigo:** mandava rodar comandos que não existem, citava a pasta `api/tests/`, que não existe, e mandava usar `kill -9` por porta e `any` para destravar entregas. Ele virou só um ponteiro para o `AGENTS.md`, com `@AGENTS.md` para o conteúdo entrar no contexto.
- **[AGENTS.md](AGENTS.md):** tem menos de 60 linhas e funciona como índice. Traz os comandos reais (cada um foi executado), as contas, as regras de camada com o gate que protege cada uma, onde ficam os testes e as proibições: supressões, `--no-verify` e matar processo por porta ou nome. O detalhe fica neste README, em `docs/` e na configuração dos gates.
- **Quem garante as regras:** são os gates e o hook, não o texto. Uma regra escrita só no documento é ignorada por agentes. Uma regra que quebra o commit, não.

## Incidentes

Erros reais cometidos por agentes durante o desenvolvimento, e a mudança que cada um gerou no harness, ficam em [docs/incidentes.md](docs/incidentes.md).
