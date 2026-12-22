// Configuração do front. Único lugar onde import.meta.env é lido (gate G5).
// O padrão é o mesmo que o código usava antes; cada cópia do Balcão informa a sua via VITE_API_URL.
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'
