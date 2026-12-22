# Registro de incidentes

Erros reais cometidos por agentes (Claude Code) durante a construção do harness, e a mudança que cada um gerou. Só entra aqui o erro que levou a uma mudança concreta em gate, hook, script ou documento. Erro barrado por um gate que já existia não é incidente: é o harness funcionando.

## Incidente 1: exclusão de `node_modules` escondia violações de G6 e G7

- **O que aconteceu:** ao montar a configuração do dependency-cruiser, o agente colocou `node_modules` em `exclude`. Os gates deixaram de acusar os serviços que importavam `express` (G6) nem os arquivos que importavam `openai` fora de `integrations/` (G7), justamente as violações que já existiam no código.
- **Contexto:** implementação do comando de gates (G1 a G10).
- **Causa:** no dependency-cruiser, `exclude` remove o módulo do grafo, junto com as arestas que chegam nele. Sem a aresta `serviço -> express`, a regra de G6 não tinha o que casar. O comportamento correto vem de `doNotFollow`, que mantém a aresta mas não entra no pacote.
- **Prevenção adicionada:** `.dependency-cruiser.cjs` usa `doNotFollow` para `node_modules` e deixa em `exclude` só `dist/`, com um comentário explicando por que `node_modules` não pode ir para `exclude`.
- **Commit:** `5320fc0`

## Incidente 2: gates filtrados diziam "Todos os gates passaram"

- **O que aconteceu:** rodando só alguns gates (`bash scripts/gates.sh G1 G3`), o agregador terminava com "Todos os gates passaram" quando as regras selecionadas passavam, mesmo com outras regras falhando no código. Um agente que lesse só a última linha concluiria que o repositório estava limpo.
- **Contexto:** implementação do comando de gates, ao testar o filtro por ID que depois seria usado pelo hook.
- **Causa:** a mensagem final não distinguia a execução completa da execução filtrada.
- **Prevenção adicionada:** `scripts/gates/run.mjs` anuncia o filtro no cabeçalho ("(só os selecionados)") e termina com "Os gates selecionados passaram (G1 G3)." quando há filtro. "Todos os gates passaram." fica reservado para a execução completa.
- **Commit:** `f84e4f7`

## Incidente 3: tipos do Prisma ausentes geravam erros falsos de G1

- **O que aconteceu:** o agente assumiu que instalar as dependências da API bastava para rodar os gates. O Prisma Client não foi gerado, e sem os tipos dele o G1 da API acusa erros em código que está correto.
- **Contexto:** primeira execução dos gates num ambiente recém-instalado (Node em container, npm 11).
- **Causa:** os tipos do Prisma Client são gerados, não versionados, e o `postinstall` que os gera não rodou, porque essa versão do npm bloqueou o script de instalação. Os gates assumiam que o client já existia.
- **Prevenção adicionada:** `scripts/lib/deps.sh` (usado por `scripts/gates.sh`, pelo hook e pelo `scripts/up.sh`) gera o Prisma Client quando `api/node_modules/.prisma/client/index.d.ts` não existe, e falha com mensagem clara se a geração falhar.
- **Commit:** `4ea3789`

## Incidente 4: `down.sh` deixou uma cópia órfã depois de um ajuste de relógio

- **O que aconteceu:** na validação de duas worktrees, `./scripts/down.sh` na cópia A respondeu "PID agora pertence a outro processo" para API, worker e front e não encerrou nada, embora os três processos fossem da cópia A e estivessem vivos. A cópia ficou rodando sem registro, e foi preciso conferir o diretório de cada processo e encerrar os grupos à mão.
- **Contexto:** Etapa 5 (duas worktrees simultâneas), logo depois de o Docker Desktop ser reiniciado.
- **Causa:** o arquivo de PID identificava o processo pelo `lstart` do `ps`, que é recalculado a partir da hora do boot. Quando o WSL sincronizou o relógio, a hora de início mostrada para processos já em execução mudou e deixou de bater com a registrada na subida. O script, por segurança, tratou os PIDs como de outro processo.
- **Prevenção adicionada:** `scripts/lib/instance.sh` (`balcao_proc_started`) passou a usar, no Linux, o `starttime` de `/proc/<pid>/stat`, que conta ticks desde o boot e não muda com ajuste de relógio. O macOS, sem `/proc`, mantém o `lstart`. A validação das duas worktrees foi refeita do zero com a correção: os 10 passos e a caixa-preta nas duas cópias passaram.
- **Commit:** `b207b45`

## Incidente 5: `up.sh` parado em silêncio com o Docker travado

- **O que aconteceu:** ao validar o fork num clone novo, como o avaliador faria, o agente rodou `./scripts/up.sh` e ele ficou 10 minutos sem imprimir uma linha. O Docker Desktop estava de pé, mas sem responder, e o `docker info` da checagem de pré-requisitos nunca retornava.
- **Contexto:** validação final do fork (fluxo do avaliador do `ENUNCIADO.md`, passo 1).
- **Causa:** as checagens do Docker no `up.sh` e no `down.sh` não tinham limite de tempo. O script tratava "Docker ausente" e "Docker parado", mas não "Docker que não responde".
- **Prevenção adicionada:** `scripts/lib/instance.sh` ganhou `balcao_timeout` (em bash puro, porque o macOS não traz o comando `timeout`) e `balcao_docker_ok`. O `up.sh` e o `down.sh` desistem depois de `BALCAO_DOCKER_TIMEOUT` segundos (padrão 20). O `up.sh` sai com "o Docker não responde (esperei 20s). Abra ou reinicie o Docker e tente de novo.". Testado com um `docker` falso que nunca responde: a subida falha em segundos com a mensagem, e a derrubada termina sem travar.
- **Commit:** `f843ba4`

## Modelo para novas entradas

```markdown
## Incidente N: [título curto]

- **O que aconteceu:** [o erro real, de forma objetiva]
- **Contexto:** [tarefa ou etapa em que aconteceu]
- **Causa:** [a lacuna no harness ou nas instruções que permitiu o erro]
- **Prevenção adicionada:** [gate, hook, script ou documento alterado]
- **Commit:** `[hash]` (confira com `git show --stat <hash>`)
```
