import { Router } from 'express'
import { StatsService } from '../../services/stats-service'
import { requireAuth, requireRole } from '../middlewares/auth'

export function createStatsRoutes(deps: { statsService: StatsService }) {
  const router = Router()

  router.get('/', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      res.json(await deps.statsService.getStats())
    } catch (err) {
      next(err)
    }
  })

  return router
}
