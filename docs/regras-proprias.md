# Regras próprias dos gates

Além das invariantes G1 a G10 do desafio, os gates (`bash scripts/gates.sh`) cobram duas regras nascidas de problemas reais do Balcão. As duas saem na mesma lista final, no formato `<ID> <arquivo> [detalhe]`.

## G11: o Prisma fica em `api/src/repositories/`

**Regra.** Em `api/src/`, só `repositories/` importa `@prisma/client` (ou `.prisma/client`), inclusive imports só de tipo. `http/` fica de fora porque o G4 já cobre esse caso, e assim cada import proibido aparece com um único ID.

**Motivação.** O G4 tira o Prisma das rotas, mas deixa aberto o resto da API. O worker de triagem (`api/src/jobs/triage-worker.ts`) é a prova: ele cria um `PrismaClient` próprio, com a URL lida direto do ambiente, sem passar pela validação de `config/` nem pelos repositórios. Com um banco por cópia, cada conexão aberta por fora dos repositórios é um lugar a mais onde a API e o worker podem apontar para bancos diferentes sem ninguém perceber. Tipos do Prisma em `services/` ou `domain/` também prendem as regras de negócio ao ORM.

**Ferramenta.** dependency-cruiser, regra `G11-prisma-fora-de-repositories` em `.dependency-cruiser.cjs`. Com `tsPreCompilationDeps: true`, ela pega `import`, `import type`, `require`, `import()` e `import('@prisma/client').Tipo`.

**Exemplos de violação.**
- `kit-gates/violacoes/G11-a-servico-com-prisma`: um serviço que instancia o `PrismaClient`.
- `kit-gates/violacoes/G11-b-tipo-prisma-no-worker`: um job que importa só o tipo `Ticket` do Prisma.

## G12: endereço fixo só em `config/`

**Regra.** Em `api/src/` e `web/src/`, fora de `api/src/config/` e `web/src/config/`, nenhum texto pode conter:
- `localhost`, `127.0.0.1` ou `0.0.0.0`, em string ou template literal;
- caminho absoluto em `/tmp`;
- nem porta literal em chamada `listen(...)`.

**Motivação.** Foi a trava que impedia duas cópias do Balcão rodando juntas. O front tinha `http://localhost:4000` em três lugares, a API tinha a origem do CORS presa em `http://localhost:5173` e os anexos de todas as cópias caíam em `/tmp/balcao/uploads`. O G5 controla quem lê variável de ambiente, mas não impede uma constante com o endereço escrito no código. Esta regra faz todo endereço passar pela configuração de cada cópia.

**Ferramenta.** ESLint, `no-restricted-syntax` em `eslint.config.mjs`, com mensagens que começam com `[G12]`. Ela fica no mesmo bloco da G5 porque as opções dessa regra não se somam entre blocos.

**Exemplos de violação.**
- `kit-gates/violacoes/G12-a-url-fixa-na-api`: uma integração com `http://127.0.0.1:4010` numa constante.
- `kit-gates/violacoes/G12-b-localhost-no-front`: um utilitário do front com `localhost:5173` num template literal.

## Como aplicar os exemplos

Os exemplos seguem o formato do `kit-gates/` (manifesto + arquivos `.modelo`). Com o `git status` limpo, rode:

```bash
bash kit-gates/verificar.sh . "bash scripts/gates.sh" G11
bash kit-gates/verificar.sh . "bash scripts/gates.sh" G12
```

O kit copia cada exemplo para dentro de `api/src` ou `web/src`, roda os gates, confere se a lista final tem a linha com o ID e o arquivo e desfaz tudo. Para aplicar um exemplo à mão, copie o arquivo `.modelo` para o caminho que ele espelha (sem o `.modelo`), rode `bash scripts/gates.sh` e apague o arquivo depois.
