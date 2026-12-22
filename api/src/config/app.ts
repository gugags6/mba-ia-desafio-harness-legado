// Configuração da API e do worker que não depende do banco. Único lugar, junto com config/env.ts,
// onde process.env é lido (gate G5). Os padrões são os mesmos que o código usava antes.
//
// Fica separado de config/env.ts porque aquele valida DATABASE_URL no import; assim módulos que só
// precisam destes valores (ex.: o cliente de IA) continuam testáveis sem banco.
const port = process.env.PORT || 4000

export const appConfig = {
  port,
  // Endereço em que a API se anuncia no log de subida.
  publicUrl: process.env.API_PUBLIC_URL || `http://localhost:${port}`,
  // Origem do front aceita pelo CORS; cada worktree aponta para a porta do seu front.
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  aiMode: process.env.AI_MODE,
  openaiApiKey: process.env.OPENAI_API_KEY,
  uploadDir: process.env.UPLOAD_DIR || '/tmp/balcao/uploads',
  triageIntervalMs: Number(process.env.TRIAGE_INTERVAL_MS || 2000),
}
