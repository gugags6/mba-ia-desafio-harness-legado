import { appConfig } from './config/app'
import { createApp } from './http/app'
import { attachmentRepository } from './repositories/attachment-repository'
import { healthRepository } from './repositories/health-repository'
import { replyRepository } from './repositories/reply-repository'
import { statsRepository } from './repositories/stats-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import { AttachmentService } from './services/attachment-service'
import { AuthService } from './services/auth-service'
import { HealthService } from './services/health-service'
import { StatsService } from './services/stats-service'
import { TicketService } from './services/ticket-service'

// Raiz de composição: monta repositórios e serviços e entrega à camada HTTP.
const ticketService = new TicketService(ticketRepository, replyRepository)

const app = createApp({
  authService: new AuthService(userRepository),
  ticketService,
  attachmentService: new AttachmentService(attachmentRepository, ticketService),
  healthService: new HealthService(healthRepository),
  statsService: new StatsService(statsRepository),
})

app.listen(appConfig.port, () => {
  console.log(`API rodando em ${appConfig.publicUrl}`)
})
