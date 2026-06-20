import { XMLParser } from 'fast-xml-parser'

/**
 * Parser XML compartilhado por todos os parsers fiscais.
 *
 * Decisões de segurança (ADR-02, SPEC §5.5):
 *   - fast-xml-parser não implementa expansão de DOCTYPE/entidades externas
 *     (XXE), diferente de parsers baseados em libxml. Isso já mitiga XXE
 *     por design, independentemente das opções abaixo.
 *   - processEntities: true mantém apenas a resolução das 5 entidades
 *     padrão do XML (&amp; &lt; &gt; &apos; &quot;), comuns em xNome/xProd
 *     (ex.: "J & J COMERCIO"). Não habilita DTD nem entidades customizadas.
 *   - parseTagValue: false mantém todos os valores como string. Decisão
 *     deliberada: queremos controlar a conversão numérica nós mesmos
 *     (toNumber, abaixo) em vez de confiar no parser para valores
 *     monetários, evitando surpresas de precisão de ponto flutuante ou
 *     de localidade.
 */
export function createXmlParser(): XMLParser {
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    processEntities: true,
    allowBooleanAttributes: true,
  })
}

/**
 * fast-xml-parser retorna um objeto único quando há apenas uma ocorrência
 * de uma tag repetível (ex.: um único <det>) e um array quando há mais de
 * uma. ensureArray normaliza os dois casos para sempre trabalharmos com
 * array, evitando bugs sutis em lotes com documentos de 1 item.
 */
export function ensureArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

/**
 * Converte valores monetários/percentuais do XML (sempre string, formato
 * "1234.56") para number. Retorna undefined para valores ausentes/vazios
 * em vez de 0, para distinguir "campo não declarado" de "valor zero" —
 * importante para RF-03 (conformidade: ausência de IBS/CBS é o sinal).
 */
export function toNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const n = typeof value === 'number' ? value : parseFloat(String(value))
  return Number.isFinite(n) ? n : undefined
}

/** Como toNumber, mas retorna 0 em vez de undefined — para campos obrigatórios. */
export function toNumberOrZero(value: unknown): number {
  return toNumber(value) ?? 0
}

/**
 * Navega um caminho de propriedades aninhadas em um objeto resultante do
 * fast-xml-parser sem lançar exceção quando um nó intermediário não existe
 * (comum: o grupo <IBSCBS> só aparece quando o item tem IBS/CBS destacado).
 */
export function getIn(obj: unknown, path: string[]): unknown {
  let current: unknown = obj
  for (const key of path) {
    if (current === undefined || current === null || typeof current !== 'object') {
      return undefined
    }
    current = (current as Record<string, unknown>)[key]
  }
  return current
}

/** Extrai uma string de um nó de texto, tolerando undefined. */
export function getText(obj: unknown, path: string[]): string {
  const value = getIn(obj, path)
  if (value === undefined || value === null) return ''
  return String(value)
}
