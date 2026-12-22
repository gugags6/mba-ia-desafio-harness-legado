import { prisma } from './prisma'

export interface HealthRepository {
  pingDatabase(): Promise<void>
}

export const healthRepository: HealthRepository = {
  async pingDatabase() {
    await prisma.$queryRaw`SELECT 1`
  },
}
