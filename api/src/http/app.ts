import express from 'express'
import cors from 'cors'
import { appConfig } from '../config/app'
import { createHealthRoutes } from './routes/health'
import { createAuthRoutes } from './routes/auth'
import { createTicketRoutes } from './routes/tickets'
import { createAttachmentRoutes } from './routes/attachments'
import { createStatsRoutes } from './routes/stats'
import { errorHandler, notFoundHandler } from './errors'
import { AttachmentService } from '../services/attachment-service'
import { AuthService } from '../services/auth-service'
import { HealthService } from '../services/health-service'
import { StatsService } from '../services/stats-service'
import { TicketService } from '../services/ticket-service'

// A camada HTTP recebe os serviços prontos; quem monta repositórios e serviços é o main.ts (gate G4).
export function createApp(deps: {
  authService: AuthService
  ticketService: TicketService
  attachmentService: AttachmentService
  healthService: HealthService
  statsService: StatsService
}) {
  const app = express()

  app.use(cors({ origin: appConfig.corsOrigin }))
  app.use(express.json())

  app.use('/api/health', createHealthRoutes(deps))
  app.use('/api/auth', createAuthRoutes(deps))
  app.use('/api/tickets', createTicketRoutes(deps))
  app.use('/api/attachments', createAttachmentRoutes(deps))
  app.use('/api/stats', createStatsRoutes(deps))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
