import type { FiscalDocument } from '@/domain/models/FiscalDocument'

/**
 * Opções de parsing. companyCnpj é opcional porque, no fluxo real de
 * upload em lote, o CNPJ raiz da empresa analisada só é conhecido depois
 * que todos os XMLs do lote já foram parseados uma primeira vez (ver
 * TaxAnalyzerService.detectCompanyCnpj). Por isso:
 *
 *   1. Parsing inicial: companyCnpj ausente → direction é um "melhor
 *      palpite" baseado no campo tpNF (saída) do próprio documento.
 *   2. Pós-detecção: TaxAnalyzerService.classifyDirections() corrige
 *      direction (e rtc_impact dos itens) de todo o lote usando o CNPJ
 *      raiz real.
 *
 * Isso evita ter que reparsear o XML inteiro só para corrigir a direção.
 */
export interface ParseOptions {
  companyCnpj?: string
}

export interface IXmlParser {
  /**
   * Indica se este parser sabe processar o XML informado.
   * Usado pelo DocumentDetector como segunda camada de confirmação
   * (a primeira é a detecção rápida por tags/namespace).
   */
  canParse(xml: string): boolean

  /**
   * Converte o XML bruto em um FiscalDocument normalizado.
   * Deve lançar FiscalParsingError (não um Error genérico) em caso de
   * falha, para que o log de processamento (RF-01.7) consiga reportar
   * o arquivo de origem.
   */
  parse(xml: string, sourceFilename: string, options?: ParseOptions): FiscalDocument
}
