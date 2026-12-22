import { describe, expect, it } from 'vitest'
import { HealthService } from './health-service'

describe('HealthService', () => {
  it('resolve quando o banco responde', async () => {
    const service = new HealthService({ pingDatabase: async () => undefined })
    await expect(service.checkDatabase()).resolves.toBeUndefined()
  })

  it('rejeita com o erro do banco quando ele não responde', async () => {
    const service = new HealthService({
      pingDatabase: async () => {
        throw new Error('conexão recusada')
      },
    })
    await expect(service.checkDatabase()).rejects.toThrow('conexão recusada')
  })
})
