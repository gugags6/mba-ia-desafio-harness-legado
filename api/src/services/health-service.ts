import { HealthRepository } from '../repositories/health-repository'

export class HealthService {
  constructor(private health: HealthRepository) {}

  // Resolve se o banco responde; rejeita com o erro do banco se não responder.
  checkDatabase() {
    return this.health.pingDatabase()
  }
}
