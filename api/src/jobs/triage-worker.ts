import { appConfig } from '../config/app'
import { classifyTicket } from '../integrations/ai-client'
import { ticketRepository } from '../repositories/ticket-repository'

// O acesso ao banco passa pelo mesmo repositório da API (gate G11): o worker não conhece o Prisma.

const interval = appConfig.triageIntervalMs

async function runOnce() {
  const tickets = await ticketRepository.listPendingTriage(10)

  for (const ticket of tickets) {
    try {
      const result = await classifyTicket(ticket)
      await ticketRepository.update(ticket.id, {
        category: result.category,
        priority: result.priority,
        triageStatus: 'done',
      })
      console.log(`chamado ${ticket.id} triado: ${result.category}/${result.priority}`)
    } catch (err) {
      console.log(`falha na triagem do chamado ${ticket.id}: ${(err as Error).message}`)
      await ticketRepository.update(ticket.id, { triageStatus: 'failed' })
    }
  }
}

async function loop() {
  try {
    await runOnce()
  } catch (err) {
    console.log('erro no worker', err)
  }
  setTimeout(loop, interval)
}

console.log(`worker de triagem rodando a cada ${interval}ms`)
loop()
