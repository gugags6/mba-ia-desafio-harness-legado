import { describe, expect, it } from 'vitest'
import { StatsService } from './stats-service'
import { StatsRepository } from '../repositories/stats-repository'

function fakeStats(rows: {
  status?: { value: string; count: number }[]
  category?: { value: string | null; count: number }[]
  priority?: { value: string | null; count: number }[]
}): StatsRepository {
  return {
    countTicketsByStatus: async () => rows.status ?? [],
    countTicketsByCategory: async () => rows.category ?? [],
    countTicketsByPriority: async () => rows.priority ?? [],
  }
}

describe('StatsService', () => {
  it('devolve todos os contadores zerados quando não há chamados', async () => {
    const stats = await new StatsService(fakeStats({})).getStats()
    expect(stats).toEqual({
      byStatus: { open: 0, in_progress: 0, resolved: 0 },
      byCategory: { billing: 0, technical: 0, account: 0, other: 0, untriaged: 0 },
      byPriority: { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 0 },
    })
  })

  it('soma os grupos e conta categoria e prioridade nulas como untriaged', async () => {
    const stats = await new StatsService(
      fakeStats({
        status: [
          { value: 'open', count: 3 },
          { value: 'resolved', count: 1 },
        ],
        category: [
          { value: 'billing', count: 2 },
          { value: null, count: 2 },
        ],
        priority: [
          { value: 'urgent', count: 1 },
          { value: null, count: 3 },
        ],
      }),
    ).getStats()
    expect(stats.byStatus).toEqual({ open: 3, in_progress: 0, resolved: 1 })
    expect(stats.byCategory).toEqual({ billing: 2, technical: 0, account: 0, other: 0, untriaged: 2 })
    expect(stats.byPriority).toEqual({ low: 0, medium: 0, high: 0, urgent: 1, untriaged: 3 })
  })

  it('mantém a ordem das chaves da resposta', async () => {
    const stats = await new StatsService(fakeStats({ category: [{ value: null, count: 1 }] })).getStats()
    expect(Object.keys(stats)).toEqual(['byStatus', 'byCategory', 'byPriority'])
    expect(Object.keys(stats.byCategory)).toEqual(['billing', 'technical', 'account', 'other', 'untriaged'])
  })
})
