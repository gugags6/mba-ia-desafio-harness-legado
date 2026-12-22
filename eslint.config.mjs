// Lint do Balcão (gates G2, G5 e G12). Rodado por scripts/gates.sh sobre api/ e web/.
//
// G2: lint sem erro e sem aviso, acusando variável/import sem uso e `any` explícito.
// G5: process.env só em api/src/config/ e import.meta.env só em web/src/config/.
// G12 (regra própria, ver docs/regras-proprias.md): endereço fixo (localhost, 127.0.0.1, 0.0.0.0,
//     pasta em /tmp ou porta literal no listen) só em api/src/config/ e web/src/config/.
// As mensagens começam com "[Gn]" para o agregador separá-las do G2.
//
// ATENÇÃO: as opções de no-restricted-syntax não se somam entre blocos; o bloco mais abaixo substitui
// o de cima para o mesmo arquivo. Por isso G5 e G12 ficam no MESMO bloco de cada pasta.
//
// Comentários de supressão não têm efeito: noInlineConfig ignora eslint-disable (e gera aviso),
// e @typescript-eslint/ban-ts-comment (no recommended) acusa @ts-ignore/@ts-expect-error/@ts-nocheck.
import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

const API_FILES = ['api/**/*.{ts,mts,cts,js,mjs,cjs}']
const WEB_FILES = ['web/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}']

const G5_API = '[G5] process.env só pode ser lido em api/src/config/'
const G5_WEB = '[G5] import.meta.env só pode ser lido em web/src/config/'

// Todas as formas de chegar ao process.env: process.env.X, process['env'], globalThis.process.env,
// const { env } = process e import { env } from 'node:process'.
const g5ApiSelectors = [
  "MemberExpression[object.name='process'][computed=false][property.name='env']",
  "MemberExpression[object.name='process'][computed=true][property.value='env']",
  "MemberExpression[object.type='MemberExpression'][object.property.name='process'][property.name='env']",
  "MemberExpression[object.type='MemberExpression'][object.property.name='process'][computed=true][property.value='env']",
  "VariableDeclarator[init.name='process'] > ObjectPattern > Property[key.name='env']",
  'ImportDeclaration[source.value=/^(node:)?process$/] > ImportSpecifier[imported.name="env"]',
].map((selector) => ({ selector, message: G5_API }))

// import.meta.env.X, import.meta['env'] e const { env } = import.meta.
const g5WebSelectors = [
  "MemberExpression[object.type='MetaProperty'][computed=false][property.name='env']",
  "MemberExpression[object.type='MetaProperty'][computed=true][property.value='env']",
  "VariableDeclarator[init.type='MetaProperty'] > ObjectPattern > Property[key.name='env']",
].map((selector) => ({ selector, message: G5_WEB }))

// Endereços que prendem a instância a um lugar fixo: impedem duas cópias rodando ao mesmo tempo.
const FIXED_HOST = '/localhost|127[.]0[.]0[.]1|0[.]0[.]0[.]0/'
const TMP_PATH = '/^[/]tmp([/]|$)/'
const g12Selectors = (message) =>
  [
    `Literal[value=${FIXED_HOST}]`,
    `TemplateElement[value.raw=${FIXED_HOST}]`,
    `Literal[value=${TMP_PATH}]`,
    `TemplateElement[value.raw=${TMP_PATH}]`,
    "CallExpression[callee.property.name='listen'] > Literal.arguments",
  ].map((selector) => ({ selector, message }))
const G12_API = '[G12] endereço fixo (host, porta ou /tmp) só pode ficar em api/src/config/'
const G12_WEB = '[G12] endereço fixo (host, porta ou /tmp) só pode ficar em web/src/config/'

export default defineConfig(
  {
    files: [...API_FILES, ...WEB_FILES],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'after-used',
          // Parâmetros obrigatórios pela assinatura (ex.: o 4º argumento do error handler do Express)
          // podem ser marcados com "_". Variáveis, imports e erros de catch não têm exceção.
          argsIgnorePattern: '^_',
          caughtErrors: 'all',
          ignoreRestSiblings: false,
        },
      ],
      '@typescript-eslint/no-explicit-any': ['error', { ignoreRestArgs: false }],
      // O recommended aceita @ts-expect-error com descrição; aqui nenhuma diretiva de supressão passa.
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true, 'ts-check': false },
      ],
    },
  },
  {
    files: ['api/src/**/*.{ts,mts,cts,js,mjs,cjs}'],
    ignores: ['api/src/config/**'],
    rules: { 'no-restricted-syntax': ['error', ...g5ApiSelectors, ...g12Selectors(G12_API)] },
  },
  {
    files: ['web/src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    ignores: ['web/src/config/**'],
    rules: { 'no-restricted-syntax': ['error', ...g5WebSelectors, ...g12Selectors(G12_WEB)] },
  },
)
