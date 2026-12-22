// Erro das regras de negócio: carrega o status e o código que a camada HTTP devolve ao cliente.
// Fica no domínio para que services/ não dependa de http/ (gate G6).
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
