/** Formata um número como moeda brasileira (R$ 1.234,56). */
export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value)
}

/**
 * Formata uma fração (0.1234) como percentual ("12,34%").
 * decimals controla as casas decimais do percentual (padrão: 2).
 */
export function formatPercent(value: number, decimals = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'percent',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)
}
