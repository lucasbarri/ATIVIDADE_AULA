import type { FiscalDocument, FiscalItem } from '@/domain/models/FiscalDocument'

/**
 * TaxAnalyzerService — lógica de apuração RTC (RF-02), conformidade
 * (RF-03), análise temporal (RF-04) e suporte à classificação de
 * direção INBOUND/OUTBOUND (RF-01.5/01.6).
 *
 * Todas as funções são puras (recebem FiscalDocument[], não leem store),
 * conforme padrão definido em CONTRIBUTING.md.
 *
 * Decisão de design importante: a "direção" de cada documento (entrada vs.
 * saída) não pode ser decidida com 100% de confiança durante o parsing
 * individual de cada XML — ela depende de qual CNPJ é "a empresa
 * analisada" no lote inteiro (RF-01.6). Por isso o fluxo correto é:
 *
 *   1. Parsear todos os XMLs do lote (direção = melhor palpite via tpNF)
 *   2. detectCompanyCnpj(documents)   → descobre o CNPJ raiz do lote
 *   3. classifyDirections(documents, companyCnpjRoot) → corrige a direção
 *      (e o rtc_impact dos itens) de todo o lote
 *   4. Só então calculateApuracao/groupByPeriod/getInconformes operam
 *      sobre dados já corrigidos.
 */

const ONLY_VALID = (doc: FiscalDocument) => doc.status === 'VALID'

function rtcTotal(doc: FiscalDocument): number {
  return (doc.totals.vIBS ?? 0) + (doc.totals.vCBS ?? 0)
}

function itemRtcTotal(item: FiscalItem): number {
  return (item.rtc.vIBS ?? 0) + (item.rtc.vCBS ?? 0)
}

// ---------------------------------------------------------------------------
// RF-01.6 — Detecção do CNPJ raiz da empresa analisada
// ---------------------------------------------------------------------------

/**
 * Retorna o CNPJ raiz (8 primeiros dígitos, identifica a empresa
 * independente da filial) mais frequente entre emitentes e destinatários
 * do lote. CPFs (11 dígitos, pessoa física) são ignorados — "CNPJ raiz"
 * pressupõe pessoa jurídica.
 */
export function detectCompanyCnpj(documents: FiscalDocument[]): string | undefined {
  const counts = new Map<string, number>()

  for (const doc of documents) {
    for (const party of [doc.issuer, doc.receiver]) {
      if (party.cnpj_cpf.length !== 14) continue
      const root = party.cnpj_cpf.slice(0, 8)
      counts.set(root, (counts.get(root) ?? 0) + 1)
    }
  }

  let best: string | undefined
  let bestCount = 0
  for (const [root, count] of counts) {
    if (count > bestCount) {
      best = root
      bestCount = count
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// RF-01.5 — Classificação INBOUND/OUTBOUND a partir do CNPJ raiz detectado
// ---------------------------------------------------------------------------

/**
 * Reclassifica direction (e rtc_impact dos itens) de todo o lote com base
 * no CNPJ raiz real da empresa analisada. Documentos cujo emitente NEM
 * destinatário batem com companyCnpjRoot mantêm a direção original
 * (palpite do parser) — pode acontecer em lotes mistos/inconsistentes.
 */
export function classifyDirections(
  documents: FiscalDocument[],
  companyCnpjRoot: string
): FiscalDocument[] {
  return documents.map((doc) => {
    const receiverRoot = doc.receiver.cnpj_cpf.slice(0, 8)
    const issuerRoot = doc.issuer.cnpj_cpf.slice(0, 8)

    let direction = doc.direction
    if (receiverRoot === companyCnpjRoot) direction = 'INBOUND'
    else if (issuerRoot === companyCnpjRoot) direction = 'OUTBOUND'

    if (direction === doc.direction) return doc

    const items: FiscalItem[] = doc.items.map((item) => {
      const hasRtc = itemRtcTotal(item) > 0
      return {
        ...item,
        rtc_impact: !hasRtc ? 'NONE' : direction === 'INBOUND' ? 'CREDIT' : 'DEBIT',
      }
    })

    return { ...doc, direction, items }
  })
}

// ---------------------------------------------------------------------------
// RF-02 — Apuração RTC
// ---------------------------------------------------------------------------

export type ApuracaoPosition = 'CREDORA' | 'DEVEDORA' | 'NEUTRA'

export interface ApuracaoResult {
  credito: number
  debito: number
  saldo: number
  entradas: number
  saidas: number
  creditRate: number
  debitRate: number
  balanceRate: number
  position: ApuracaoPosition
  documentCount: number
}

/**
 * RF-02.1 a RF-02.5. Considera apenas documentos com status VALID —
 * cancelados/denegados não compõem a apuração.
 *
 * Índices (RF-02.4):
 *   creditRate  = credito / entradas
 *   debitRate   = debito  / saidas
 *   balanceRate = saldo   / saidas   (ADR registrado no ROADMAP: o índice
 *                 de saldo usa saídas como base, não o total geral, pois
 *                 mede o peso do saldo sobre cada R$ vendido)
 */
export function calculateApuracao(documents: FiscalDocument[]): ApuracaoResult {
  const valid = documents.filter(ONLY_VALID)

  let credito = 0
  let debito = 0
  let entradas = 0
  let saidas = 0

  for (const doc of valid) {
    if (doc.direction === 'INBOUND') {
      credito += rtcTotal(doc)
      entradas += doc.total_value
    } else {
      debito += rtcTotal(doc)
      saidas += doc.total_value
    }
  }

  const saldo = credito - debito
  const creditRate = entradas > 0 ? credito / entradas : 0
  const debitRate = saidas > 0 ? debito / saidas : 0
  const balanceRate = saidas > 0 ? saldo / saidas : 0

  const position: ApuracaoPosition = saldo > 0 ? 'CREDORA' : saldo < 0 ? 'DEVEDORA' : 'NEUTRA'

  return {
    credito,
    debito,
    saldo,
    entradas,
    saidas,
    creditRate,
    debitRate,
    balanceRate,
    position,
    documentCount: valid.length,
  }
}

// ---------------------------------------------------------------------------
// RF-02.6 — Agrupamento por CFOP
// ---------------------------------------------------------------------------

export interface CfopGroup {
  cfop: string
  credito: number
  debito: number
  itemCount: number
}

export function groupByCfop(documents: FiscalDocument[]): CfopGroup[] {
  const groups = new Map<string, CfopGroup>()

  for (const doc of documents.filter(ONLY_VALID)) {
    for (const item of doc.items) {
      const cfop = item.cfop || '(sem CFOP)'
      const amount = itemRtcTotal(item)
      const existing = groups.get(cfop) ?? { cfop, credito: 0, debito: 0, itemCount: 0 }

      if (doc.direction === 'INBOUND') existing.credito += amount
      else existing.debito += amount
      existing.itemCount += 1

      groups.set(cfop, existing)
    }
  }

  return Array.from(groups.values()).sort((a, b) => b.credito + b.debito - (a.credito + a.debito))
}

// ---------------------------------------------------------------------------
// RF-04 — Análise temporal
// ---------------------------------------------------------------------------

export type PeriodGranularity = 'MONTH' | 'QUARTER'

export interface PeriodGroup {
  periodKey: string
  label: string
  credito: number
  debito: number
  saldo: number
  entradas: number
  saidas: number
  creditRate: number
  debitRate: number
  balanceRate: number
  saldoAcumulado: number
}

const MONTHS_PT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
]

function getPeriodKey(isoDate: string, granularity: PeriodGranularity): string {
  const date = new Date(isoDate)
  const year = date.getFullYear()
  const month = date.getMonth()
  if (granularity === 'QUARTER') {
    const quarter = Math.floor(month / 3) + 1
    return `${year}-Q${quarter}`
  }
  return `${year}-${String(month + 1).padStart(2, '0')}`
}

function getPeriodLabel(periodKey: string, granularity: PeriodGranularity): string {
  if (granularity === 'QUARTER') {
    const [year = '', q = ''] = periodKey.split('-Q')
    return `${q}T/${year.slice(2)}`
  }
  const [year = '', month = ''] = periodKey.split('-')
  const monthLabel = MONTHS_PT[parseInt(month, 10) - 1] ?? month
  return `${monthLabel}/${year.slice(2)}`
}

/**
 * RF-04.1, RF-04.3, RF-04.4. Retorna os períodos ordenados
 * cronologicamente, cada um com seus próprios índices (RF-04.4,
 * consistentes com a fórmula de RF-02.4) e o saldo acumulado progressivo
 * (RF-04.3 — base do gráfico AreaChart).
 */
export function groupByPeriod(
  documents: FiscalDocument[],
  granularity: PeriodGranularity = 'MONTH'
): PeriodGroup[] {
  const valid = documents.filter(ONLY_VALID)
  const buckets = new Map<string, { credito: number; debito: number; entradas: number; saidas: number }>()

  for (const doc of valid) {
    const key = getPeriodKey(doc.issue_date, granularity)
    const bucket = buckets.get(key) ?? { credito: 0, debito: 0, entradas: 0, saidas: 0 }

    if (doc.direction === 'INBOUND') {
      bucket.credito += rtcTotal(doc)
      bucket.entradas += doc.total_value
    } else {
      bucket.debito += rtcTotal(doc)
      bucket.saidas += doc.total_value
    }

    buckets.set(key, bucket)
  }

  const sortedKeys = Array.from(buckets.keys()).sort()

  let saldoAcumulado = 0
  return sortedKeys.map((key) => {
    const bucket = buckets.get(key)!
    const saldo = bucket.credito - bucket.debito
    saldoAcumulado += saldo

    return {
      periodKey: key,
      label: getPeriodLabel(key, granularity),
      credito: bucket.credito,
      debito: bucket.debito,
      saldo,
      entradas: bucket.entradas,
      saidas: bucket.saidas,
      creditRate: bucket.entradas > 0 ? bucket.credito / bucket.entradas : 0,
      debitRate: bucket.saidas > 0 ? bucket.debito / bucket.saidas : 0,
      balanceRate: bucket.saidas > 0 ? saldo / bucket.saidas : 0,
      saldoAcumulado,
    }
  })
}

// ---------------------------------------------------------------------------
// Resumo por tipo de documento — entradas/saídas por NF-e, NFC-e, CT-e, NFS-e
// ---------------------------------------------------------------------------

export interface DocumentTypeSummary {
  document_type: FiscalDocument['document_type']
  countInbound: number
  countOutbound: number
  valueInbound: number
  valueOutbound: number
  credito: number
  debito: number
}

const DOCUMENT_TYPE_ORDER: FiscalDocument['document_type'][] = ['NFE', 'NFCE', 'CTE', 'NFSE']

/**
 * Resumo agregado por tipo de documento (NF-e, NFC-e, CT-e, NFS-e),
 * separando entradas e saídas — visão consolidada para relatórios.
 * DANFe não aparece aqui: é a representação impressa da NF-e, não um
 * tipo de XML próprio, então seus dados já estão dentro de "NFE".
 */
export function groupByDocumentType(documents: FiscalDocument[]): DocumentTypeSummary[] {
  const groups = new Map<FiscalDocument['document_type'], DocumentTypeSummary>()

  for (const doc of documents.filter(ONLY_VALID)) {
    const existing = groups.get(doc.document_type) ?? {
      document_type: doc.document_type,
      countInbound: 0,
      countOutbound: 0,
      valueInbound: 0,
      valueOutbound: 0,
      credito: 0,
      debito: 0,
    }

    if (doc.direction === 'INBOUND') {
      existing.countInbound += 1
      existing.valueInbound += doc.total_value
      existing.credito += rtcTotal(doc)
    } else {
      existing.countOutbound += 1
      existing.valueOutbound += doc.total_value
      existing.debito += rtcTotal(doc)
    }

    groups.set(doc.document_type, existing)
  }

  return DOCUMENT_TYPE_ORDER.filter((t) => groups.has(t)).map((t) => groups.get(t)!)
}

// ---------------------------------------------------------------------------
// RF-03 — Análise de conformidade
// ---------------------------------------------------------------------------

export interface InconformeResult {
  document: FiscalDocument
  reason: string
}

/**
 * RF-03.1: emitentes do regime Normal (RPA) são obrigados a destacar
 * IBS/CBS a partir de 2026. Um documento de regime RPA, válido, emitido
 * em 2026 ou depois, sem nenhum valor de IBS/CBS declarado (nem no
 * documento, nem em nenhum item) é uma inconformidade.
 *
 * NFS-e é excluída desta checagem: diferente da NF-e/CT-e (schema federal
 * único, já obrigatório nacionalmente), a adoção do campo IBS/CBS em
 * NFS-e depende de cada prefeitura atualizar seu próprio sistema — em
 * 2026 isso ainda está bem desigual entre municípios (confirmado com XML
 * real: um prestador RPA legítimo, em dia com suas obrigações, pode
 * simplesmente estar num município que ainda não implementou o campo).
 * Marcar isso como "inconformidade" geraria falsos positivos sistemáticos
 * para serviços. Se a sua prefeitura já exige o campo, esse comportamento
 * pode ser ajustado aqui.
 */
export function getInconformes(documents: FiscalDocument[]): InconformeResult[] {
  const cutoff = new Date('2026-01-01T00:00:00-03:00')

  return documents
    .filter(ONLY_VALID)
    .filter((doc) => doc.document_type !== 'NFSE')
    .filter((doc) => doc.tax_regime === 'RPA')
    .filter((doc) => new Date(doc.issue_date) >= cutoff)
    .filter((doc) => doc.totals.vIBS === undefined && doc.totals.vCBS === undefined)
    .map((doc) => ({
      document: doc,
      reason: `Emitente em Regime Normal (RPA) sem IBS/CBS destacado em ${doc.issue_date}`,
    }))
}
