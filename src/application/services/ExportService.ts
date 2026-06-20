import * as XLSX from 'xlsx'
import type { FiscalDocument } from '@/domain/models/FiscalDocument'
import { calculateApuracao } from './TaxAnalyzerService'

/**
 * ExportService — uso exclusivo de ESCRITA da lib xlsx (ADR-10:
 * vulnerabilidade de prototype pollution conhecida afeta apenas leitura,
 * então não migramos para ExcelJS). Nunca chamar XLSX.read/readFile aqui.
 */

interface DocumentRow {
  Tipo: string
  'Chave de Acesso': string
  Emitente: string
  'CNPJ/CPF Emitente': string
  Destinatário: string
  'CNPJ/CPF Destinatário': string
  Emissão: string
  Direção: string
  Regime: string
  Status: string
  'Valor Total': number
  'IBS': number | string
  'CBS': number | string
}

function toDocumentRows(documents: FiscalDocument[]): DocumentRow[] {
  return documents.map((d) => ({
    Tipo: d.document_type,
    'Chave de Acesso': d.access_key,
    Emitente: d.issuer.name,
    'CNPJ/CPF Emitente': d.issuer.cnpj_cpf,
    Destinatário: d.receiver.name,
    'CNPJ/CPF Destinatário': d.receiver.cnpj_cpf,
    Emissão: d.issue_date,
    Direção: d.direction === 'INBOUND' ? 'ENTRADA' : 'SAÍDA',
    Regime: d.tax_regime,
    Status: d.status,
    'Valor Total': d.total_value,
    IBS: d.totals.vIBS ?? 'não declarado',
    CBS: d.totals.vCBS ?? 'não declarado',
  }))
}

function timestamp(): string {
  return new Date().toISOString().slice(0, 10)
}

/** RF: exportar Excel com 2 abas — Documentos e Apuração (ADR-10). */
export function exportToExcel(documents: FiscalDocument[]): void {
  const apuracao = calculateApuracao(documents)

  const wb = XLSX.utils.book_new()

  const wsDocs = XLSX.utils.json_to_sheet(toDocumentRows(documents))
  XLSX.utils.book_append_sheet(wb, wsDocs, 'Documentos')

  const wsApuracao = XLSX.utils.json_to_sheet([
    {
      'Crédito IBS/CBS': apuracao.credito,
      'Débito IBS/CBS': apuracao.debito,
      Saldo: apuracao.saldo,
      Entradas: apuracao.entradas,
      Saídas: apuracao.saidas,
      'Índice de Crédito': apuracao.creditRate,
      'Índice de Débito': apuracao.debitRate,
      'Índice de Saldo': apuracao.balanceRate,
      Posição: apuracao.position,
      'Documentos Válidos': apuracao.documentCount,
    },
  ])
  XLSX.utils.book_append_sheet(wb, wsApuracao, 'Apuração')

  XLSX.writeFile(wb, `apuracao-rtc-${timestamp()}.xlsx`)
}

/** RF: exportar CSV simples com a lista de documentos. */
export function exportToCSV(documents: FiscalDocument[]): void {
  const ws = XLSX.utils.json_to_sheet(toDocumentRows(documents))
  const csv = XLSX.utils.sheet_to_csv(ws)

  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `apuracao-rtc-${timestamp()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
