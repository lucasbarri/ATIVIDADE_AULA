/**
 * Modelos de domínio centrais — Simples Apuração RTC.
 *
 * Conforme SPEC_ARCHITECTURE_v3.md §4.1, com os campos confirmados a partir
 * de XMLs reais de NF-e (versão 4.00, schema IBS/CBS conforme NT 2025.002):
 *
 *   - O grupo de tributação fica em det.imposto.IBSCBS.gIBSCBS, com vIBS no
 *     nível do grupo e vCBS dentro do subgrupo gCBS.
 *   - Os totais do documento ficam em total.IBSCBSTot (gIBS.vIBS / gCBS.vCBS),
 *     que é a fonte preferencial — mais confiável que somar os itens.
 *   - O regime tributário do emitente vem diretamente de emit.CRT
 *     (1/2 = Simples Nacional, 3 = Regime Normal/RPA). MEI não tem CRT
 *     próprio no schema da NF-e; ver nota em ParserNFe.ts.
 *
 * IMPORTANTE: a estrutura de CT-e e NFS-e neste arquivo foi modelada por
 * analogia com a NF-e e com a documentação pública da Reforma Tributária,
 * pois não tivemos acesso a fixtures reais desses dois tipos. Validar com
 * XMLs reais antes de confiar nesses dois parsers em produção.
 */

export type DocumentType = 'NFE' | 'NFCE' | 'CTE' | 'NFSE'

export type DocumentPurpose = 'NORMAL' | 'COMPLEMENTAR' | 'AJUSTE' | 'DEVOLUCAO'

export type TaxRegime = 'RPA' | 'SIMPLES_NACIONAL' | 'MEI'

export type DocumentDirection = 'INBOUND' | 'OUTBOUND'

export type DocumentStatus = 'VALID' | 'CANCELLED' | 'DENIED'

export type RtcImpact = 'CREDIT' | 'DEBIT' | 'NONE'

export interface FiscalParty {
  cnpj_cpf: string
  name: string
}

export interface RtcValues {
  vIBS?: number
  vCBS?: number
}

export interface FiscalItem {
  item_number: number
  description: string
  cfop: string
  ncm: string
  gross_value: number
  net_value: number
  rtc: RtcValues
  rtc_impact: RtcImpact
}

export interface FiscalDocumentTotals extends RtcValues {
  [key: string]: number | undefined
}

export interface FiscalDocument {
  access_key: string
  document_type: DocumentType
  version: string
  issue_date: string
  purpose: DocumentPurpose
  tax_regime: TaxRegime
  direction: DocumentDirection
  issuer: FiscalParty
  receiver: FiscalParty
  total_value: number
  totals: FiscalDocumentTotals
  items: FiscalItem[]
  status: DocumentStatus
  source_filename: string
  raw_xml: string
}

/**
 * Resultado de detecção de tipo de documento, usado pelo DocumentDetector
 * antes de delegar ao parser correto via ParserFactory.
 */
export interface DetectionResult {
  document_type: DocumentType
  confidence: 'HIGH' | 'LOW'
}

/**
 * Erro estruturado de parsing, usado para alimentar o log de processamento
 * (RF-01.7) sem interromper o lote inteiro por causa de um XML inválido.
 */
export class FiscalParsingError extends Error {
  constructor(
    message: string,
    public readonly source_filename: string,
    public override readonly cause?: unknown
  ) {
    super(message)
    this.name = 'FiscalParsingError'
  }
}
