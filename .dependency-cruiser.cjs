// Regras de dependência do Balcão (gates G4, G6, G7, G8 e G9). Rodado por scripts/gates.sh sobre api/ e web/.
// O nome de cada regra começa com o ID do gate; o agregador usa esse prefixo para montar a lista final.
//
// tsPreCompilationDeps: true faz o cruiser enxergar dependências que somem na compilação
// (`import type`, `export type ... from`, `import('x').Tipo`), exigência explícita de G6 e G8.
// Além de import/export, o extrator de TypeScript também cobre require(), import() dinâmico
// e `import x = require()`.

// Pacotes: casa o caminho resolvido (…/node_modules/pacote/…) e o nome cru quando não resolve.
const pkg = (...names) => {
  const alt = names.map((n) => n.replace(/[.]/g, '\\.')).join('|')
  return `(^|/)node_modules/(${alt})(/|$)|^(${alt})(/|$)`
}

const PRISMA = pkg('@prisma/client', '.prisma/client')
const EXPRESS_MULTER = pkg(
  'express',
  'express-serve-static-core',
  'multer',
  '@types/express',
  '@types/express-serve-static-core',
  '@types/multer',
)
const OPENAI = pkg('openai')

module.exports = {
  forbidden: [
    {
      name: 'G4-http-importa-prisma',
      comment: 'Nada em api/src/http/ importa @prisma/client. O acesso a dados fica em repositories/, atrás de services/.',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: PRISMA },
    },
    {
      name: 'G4-http-importa-repositories',
      comment: 'Nada em api/src/http/ importa módulos de api/src/repositories/. A rota fala com services/.',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: '^api/src/repositories/' },
    },
    {
      name: 'G6-services-importa-express-multer',
      comment: 'Nada em api/src/services/ importa express ou multer, nem só o tipo.',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: { path: EXPRESS_MULTER },
    },
    {
      name: 'G6-services-importa-http',
      comment: 'Nada em api/src/services/ importa módulos de api/src/http/, nem só o tipo.',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: { path: '^api/src/http/' },
    },
    {
      name: 'G7-openai-fora-de-integrations',
      comment: 'O pacote openai só é importado em api/src/integrations/.',
      severity: 'error',
      from: { pathNot: '^api/src/integrations/' },
      to: { path: OPENAI },
    },
    {
      name: 'G8-web-importa-api',
      comment: 'Nada em web/ importa arquivos de api/, nem só o tipo.',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      // Regra própria (motivação em docs/regras-proprias.md). http/ fica de fora porque o G4 já cobre
      // esse caso; assim cada import proibido aparece com um único ID.
      name: 'G11-prisma-fora-de-repositories',
      comment: '@prisma/client só é importado em api/src/repositories/ (nem só o tipo).',
      severity: 'error',
      from: { path: '^api/src/', pathNot: '^api/src/(repositories|http)/' },
      to: { path: PRISMA },
    },
    {
      name: 'G9-import-circular',
      comment: 'Nenhum import circular em api/src/ nem em web/src/.',
      severity: 'error',
      from: { path: '^(api|web)/src/' },
      to: { circular: true },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    moduleSystems: ['cjs', 'es6'],
    // Pacotes de terceiros não são analisados por dentro, mas os imports que apontam para eles continuam
    // no grafo. Atenção: não colocar node_modules em `exclude`, que apaga também essas arestas e
    // desliga G4 (@prisma/client), G6 (express/multer) e G7 (openai) sem nenhum aviso.
    doNotFollow: { path: '(^|/)node_modules/' },
    // Só saída de build (no .gitignore); nenhum arquivo-fonte de api/ ou web/ fica de fora.
    exclude: { path: '(^|/)dist/' },
    enhancedResolveOptions: {
      extensions: ['.ts', '.tsx', '.d.ts', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json'],
      exportsFields: ['exports'],
      conditionNames: ['types', 'import', 'require', 'node', 'default'],
      mainFields: ['types', 'typings', 'module', 'main'],
    },
  },
}
