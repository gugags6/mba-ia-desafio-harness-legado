// Usuário autenticado pendurado na requisição pelo middleware requireAuth (mesmo padrão que o multer usa
// para req.file). Com isso a camada HTTP não precisa de `any` para chegar ao usuário.
import type { CurrentUser } from '../domain/ticket'

declare global {
  namespace Express {
    interface Request {
      user?: CurrentUser
    }
  }
}
