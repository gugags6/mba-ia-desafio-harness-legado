# AGENTS.md

Balcão: central de chamados. `api/` (Express + Prisma + worker de triagem), `web/` (React + Vite), `blackbox/` (testes caixa-preta da API, que são o contrato). Requisitos: Node 22+, Docker com `docker compose`, git.

## Comandos (rodar na raiz da worktree)

- `./scripts/up.sh`: sobe a instância desta worktree (Postgres próprio, migrations, seed idempotente, API, worker e front, com portas próprias) e ativa o hook. Pode rodar de novo sem duplicar nada. Endereços e config ficam em `.balcao/instance.env`, e os logs em `.balcao/logs/`.
- `./scripts/down.sh`: derruba só o que esta worktree registrou em `.balcao/` (front, worker, API e o Postgres dela). Preserva os dados e pode rodar várias vezes.
- `bash scripts/gates.sh`: roda G1 a G12. Imprime uma linha por violação (`<ID> <arquivo>`) e sai com 1 se alguma falhar.
- `bash scripts/gates.sh G1 G2 G5 G12`: roda só os IDs citados. É o que o pre-commit executa, sobre o conteúdo staged.
- `npm run gates`: o mesmo que `bash scripts/gates.sh`.

## Testes

- Unitários: `cd api && npm test`. Ficam ao lado do código, em `api/src/**/*.test.ts`, e não usam banco.
- Integração: `cd api && npm run test:integration`. Ficam em `api/test/integration/` e usam o banco de `DATABASE_URL_TEST`.
- Caixa-preta: `cd blackbox && npm test`. Exigem a API e o worker no ar e usam `API_URL` (padrão `http://localhost:4000`).
- Nenhuma mudança pode alterar rotas, payloads, status HTTP, códigos de erro ou contas da seed.

## Contas da seed (`api/prisma/seed.ts`)

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Camadas da API (`api/src/`), verificadas pelos gates

- `main.ts`: raiz de composição. Monta repositórios e serviços e entrega a `createApp`. O worker (`jobs/triage-worker.ts`) usa `repositories/` e `integrations/`.
- `http/`: rotas, middlewares e formato de erro `{"error","message"}`. Não importa `@prisma/client` nem `repositories/` (G4).
- `services/`: regras de negócio. Lançam `AppError` (`domain/errors.ts`) ou erro próprio que a rota traduz (`auth-service.ts`). Não importam `express`, `multer` nem `http/`, nem mesmo só como tipo (G6).
- `repositories/`: único lugar com Prisma (G11).
- `integrations/`: único lugar que importa `openai` (G7).
- `config/`: único lugar com `process.env` na API (G5). No front, `import.meta.env` só em `web/src/config/`.
- Endereços fixos (localhost, `/tmp`, porta no `listen`) só ficam em `config/` (G12).
- `web/` não importa nada de `api/`, nem mesmo só como tipo (G8). Sem imports circulares (G9). Sem código, export ou dependência sem uso (G10).

## Regras para agentes

- Não use supressões (`eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`). Não exclua arquivos das ferramentas. Corrija a causa.
- Não use `git commit --no-verify`. Se o hook falhar, corrija e rode `git add` de novo.
- Não mate processos por porta ou por nome (`kill -9`, `pkill`). Use `./scripts/down.sh`, que só encerra os desta worktree.
- Configuração nova entra em `api/src/config/app.ts` ou `web/src/config/env.ts`, com padrão igual ao comportamento atual.
- Não commite `.env` nem `.balcao/`.

## Documentação detalhada

- `README.md`: como subir e testar, contas e problemas comuns.
- `ENUNCIADO.md`: requisitos do desafio e definição de G1 a G10.
- `docs/regras-proprias.md`: G11 e G12, com motivação e exemplos de violação.
- `kit-gates/README.md`: kit de violações para validar os gates.
- Configuração dos gates: `scripts/gates/run.mjs`, `eslint.config.mjs`, `.dependency-cruiser.cjs`, `knip.json`, `.githooks/pre-commit`.
