import { prisma } from './prisma'

export interface StatsRepository {
  countTicketsByStatus(): Promise<{ value: string; count: number }[]>
  countTicketsByCategory(): Promise<{ value: string | null; count: number }[]>
  countTicketsByPriority(): Promise<{ value: string | null; count: number }[]>
}

export const statsRepository: StatsRepository = {
  async countTicketsByStatus() {
    const rows = await prisma.ticket.groupBy({ by: ['status'], _count: { _all: true } })
    return rows.map((row) => ({ value: row.status, count: row._count._all }))
  },

  async countTicketsByCategory() {
    const rows = await prisma.ticket.groupBy({ by: ['category'], _count: { _all: true } })
    return rows.map((row) => ({ value: row.category, count: row._count._all }))
  },

  async countTicketsByPriority() {
    const rows = await prisma.ticket.groupBy({ by: ['priority'], _count: { _all: true } })
    return rows.map((row) => ({ value: row.priority, count: row._count._all }))
  },
}
