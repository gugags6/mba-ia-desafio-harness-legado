// Agregador dos gates do Balcão (G1 a G10 e as regras próprias G11 e G12).
// Use pela porta de entrada: bash scripts/gates.sh [G1 G2 ...]
//
// Roda todas as verificações (em paralelo, sem parar na primeira falha), normaliza a saída de cada
// ferramenta e termina com uma linha por violação: "<ID> <arquivo> [detalhe]".
// Sai com 1 se houver qualquer violação. Uma ferramenta que quebra também conta como violação,
// para que um erro de configuração nunca passe como "zero problemas".
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const LOGS = mkdtempSync(join(tmpdir(), 'balcao-gates-'))

const bin = (pkgDir, name) => {
  const own = join(ROOT, pkgDir, 'node_modules/.bin', name)
  return existsSync(own) ? own : join(ROOT, 'node_modules/.bin', name)
}

const rel = (p) => {
  const abs = isAbsolute(p) ? p : resolve(ROOT, p)
  return relative(ROOT, abs).split('\\').join('/')
}

function run(cmd, args, { cwd = ROOT, logName }) {
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('error', (err) => done({ code: 127, out: String(err) }))
    child.on('close', (code) => {
      writeLog(logName, out)
      done({ code: code ?? 1, out })
    })
  })
}

function writeLog(name, text) {
  if (name) writeFileSync(join(LOGS, `${name}.log`), text)
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

const crashed = (id, tool, code) => [`${id} ${tool} falhou ao executar (código ${code}; log em ${LOGS})`]

// ---------- G1: tsc --noEmit em api/ e web/ ----------
async function typecheck(pkg) {
  const { code, out } = await run(bin(pkg, 'tsc'), ['--noEmit', '--pretty', 'false', '-p', `${pkg}/tsconfig.json`], {
    logName: `G1-${pkg}`,
  })
  if (code === 0) return []
  const found = []
  for (const line of out.split('\n')) {
    const withFile = line.match(/^(.+?)\((\d+),\d+\): error (TS\d+)/)
    if (withFile) found.push(`G1 ${rel(withFile[1])}:${withFile[2]} ${withFile[3]}`)
    else if (/^error TS\d+/.test(line)) found.push(`G1 ${pkg}/tsconfig.json`)
  }
  return found.length ? found : crashed('G1', `tsc (${pkg})`, code)
}

// ---------- G2 e G5: ESLint em api/ e web/ ----------
async function lint() {
  const outFile = join(LOGS, 'eslint.json')
  const { code } = await run(
    bin('.', 'eslint'),
    ['api', 'web', '--max-warnings', '0', '--no-warn-ignored', '-f', 'json', '-o', outFile],
    { logName: 'G2-eslint' },
  )
  const report = readJson(outFile)
  if (!report) return crashed('G2', 'eslint', code)
  const found = []
  for (const file of report) {
    for (const msg of file.messages) {
      // Regras estruturais (ex.: G5) marcam a mensagem com "[Gn]"; o resto é lint comum (G2).
      const tagged = msg.message.match(/^\[(G\d+)\]/)
      const id = tagged ? tagged[1] : 'G2'
      found.push(`${id} ${rel(file.filePath)}:${msg.line ?? 0} ${msg.ruleId ?? 'eslint'}`)
    }
  }
  if (code !== 0 && found.length === 0) return crashed('G2', 'eslint', code)
  return found
}

// ---------- G3: testes unitários da API ----------
async function unitTests() {
  const outFile = join(LOGS, 'vitest.json')
  const { code } = await run(bin('api', 'vitest'), ['run', '--reporter=json', `--outputFile=${outFile}`], {
    cwd: join(ROOT, 'api'),
    logName: 'G3-vitest',
  })
  const report = readJson(outFile)
  if (!report) return crashed('G3', 'vitest', code)
  const found = (report.testResults || []).filter((t) => t.status !== 'passed').map((t) => `G3 ${rel(t.name)}`)
  if (code !== 0 && found.length === 0) return [`G3 api vitest saiu com código ${code} sem apontar arquivo (log em ${LOGS})`]
  return found
}

// ---------- G4, G6, G7, G8, G9: dependency-cruiser ----------
async function dependencies() {
  const outFile = join(LOGS, 'depcruise.json')
  const { code } = await run(
    bin('.', 'depcruise'),
    ['api', 'web', '--config', '.dependency-cruiser.cjs', '--output-type', 'json', '--output-to', outFile],
    { logName: 'G4-G9-depcruise' },
  )
  const report = readJson(outFile)
  if (!report?.summary) return ['G4', 'G6', 'G7', 'G8', 'G9', 'G11'].flatMap((id) => crashed(id, 'dependency-cruiser', code))
  const found = []
  for (const v of report.summary.violations) {
    const id = (v.rule.name.match(/^(G\d+)/) || [])[1]
    if (!id) continue
    if (v.cycle?.length) {
      // Cada arquivo do ciclo recebe a sua linha: qualquer um deles pode ser o "culpado".
      for (const file of [v.from, ...v.cycle.map((c) => c.name)]) {
        if (/^(api|web)\/src\//.test(file)) found.push(`${id} ${file}`)
      }
    } else {
      found.push(`${id} ${v.from} -> ${v.to}`)
    }
  }
  if (code !== 0 && found.length === 0) return crashed('G4', 'dependency-cruiser', code)
  return found
}

// ---------- G10: knip (arquivos, exports, tipos e dependências sem uso) ----------
const DEP_TYPES = ['dependencies', 'devDependencies', 'optionalPeerDependencies', 'unlisted', 'unresolved', 'binaries']
const SYMBOL_TYPES = ['exports', 'nsExports', 'types', 'nsTypes', 'enumMembers', 'namespaceMembers', 'duplicates']

async function deadCode() {
  const outFile = join(LOGS, 'knip.json')
  const { code } = await run(
    bin('.', 'knip'),
    ['--workspace', 'api', '--workspace', 'web', '--no-progress', '--no-config-hints', '--reporter', 'json', '--output-file', `json=${outFile}`],
    { logName: 'G10-knip' },
  )
  const report = readJson(outFile)
  if (!report) return crashed('G10', 'knip', code)
  const found = []
  // "suppressed" também conta: um arquivo de supressões do knip não pode esconder violação.
  for (const row of [...(report.issues || []), ...(report.suppressed || [])]) {
    const file = rel(row.file)
    if (row.files?.length) found.push(`G10 ${file} arquivo sem uso`)
    for (const type of DEP_TYPES) {
      for (const item of row[type] || []) found.push(`G10 ${file} ${item.name}`)
    }
    for (const type of SYMBOL_TYPES) {
      for (const item of row[type] || []) {
        const name = Array.isArray(item) ? item.map((i) => i.name).join(',') : item.name
        found.push(`G10 ${file} ${type === 'types' || type === 'nsTypes' ? 'tipo' : 'export'} sem uso: ${name}`)
      }
    }
  }
  if (code !== 0 && found.length === 0) return crashed('G10', 'knip', code)
  return found
}

// O knip sempre ignora exports marcados com @public, @beta ou @alias, sem opção para desligar.
// Esta varredura impede que essas tags sejam usadas para esconder export sem uso.
function knipTags() {
  const found = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === 'dist') continue
      const full = join(dir, name)
      if (statSync(full).isDirectory()) walk(full)
      else if (/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(name)) {
        const text = readFileSync(full, 'utf8')
        const tag = text.match(/\/\*\*[\s\S]*?(@public|@beta|@alias)\b[\s\S]*?\*\//)
        if (tag) found.push(`G10 ${rel(full)} tag ${tag[1]} esconde export do knip`)
      }
    }
  }
  for (const dir of ['api/src', 'web/src']) if (existsSync(join(ROOT, dir))) walk(join(ROOT, dir))
  return found
}

const CHECKS = [
  { ids: ['G1'], label: 'G1  tipos (api)', fn: () => typecheck('api') },
  { ids: ['G1'], label: 'G1  tipos (web)', fn: () => typecheck('web') },
  { ids: ['G2', 'G5', 'G12'], label: 'G2  lint + G5 env + G12 endereço fixo', fn: lint },
  { ids: ['G3'], label: 'G3  testes unitários', fn: unitTests },
  { ids: ['G4', 'G6', 'G7', 'G8', 'G9', 'G11'], label: 'G4 G6 G7 G8 G9 G11  dependências', fn: dependencies },
  { ids: ['G10'], label: 'G10 código morto', fn: async () => [...(await deadCode()), ...knipTags()] },
]

const only = process.argv.slice(2).map((a) => a.toUpperCase())
const selected = only.length ? CHECKS.filter((c) => c.ids.some((id) => only.includes(id))) : CHECKS

const shownIds = only.length ? only : [...new Set(selected.flatMap((c) => c.ids))]
console.log(`Gates do Balcão: ${shownIds.join(' ')}${only.length ? ' (só os selecionados)' : ''}`)
const started = Date.now()
const results = await Promise.all(
  selected.map(async (check) => {
    const t0 = Date.now()
    let lines
    try {
      lines = await check.fn()
    } catch (err) {
      lines = [`${check.ids[0]} ${check.label} erro interno do agregador: ${err.message}`]
    }
    if (only.length) lines = lines.filter((l) => only.includes(l.split(' ')[0]))
    return { check, lines, secs: ((Date.now() - t0) / 1000).toFixed(1) }
  }),
)

for (const { check, lines, secs } of results) {
  console.log(`  ${lines.length ? 'FALHOU' : 'ok    '} ${check.label} (${secs}s)${lines.length ? `: ${lines.length}` : ''}`)
}

const all = [...new Set(results.flatMap((r) => r.lines))].sort((a, b) => {
  const [ia, ib] = [a, b].map((l) => Number(l.match(/^G(\d+)/)?.[1] ?? 99))
  return ia - ib || a.localeCompare(b)
})

console.log(`Logs das ferramentas: ${LOGS}`)
console.log(`Tempo total: ${((Date.now() - started) / 1000).toFixed(1)}s`)
if (all.length === 0) {
  console.log(only.length ? `\nOs gates selecionados passaram (${only.join(' ')}).` : '\nTodos os gates passaram.')
  process.exit(0)
}
console.log(`\n== Violações (${all.length}) ==`)
for (const line of all) console.log(line)
process.exit(1)
