import type { IXmlParser, ParseOptions } from './IXmlParser'
import {
  FiscalDocument,
  FiscalDocumentTotals,
  FiscalItem,
  FiscalParsingError,
  TaxRegime,
  DocumentPurpose,
  DocumentStatus,
  DocumentDirection,
} from '@/domain/models/FiscalDocument'
import { createXmlParser, ensureArray, getIn, getText, toNumber, toNumberOrZero } from './xmlUtils'

/**
 * Parser de NF-e (modelo 55), versão 4.00, com o grupo IBS/CBS da
 * Reforma Tributária (NT 2025.002).
 *
 * Estrutura confirmada a partir de XMLs reais autorizados em produção
 * (maio/2026):
 *
 *   nfeProc (ou NFe solto, sem protocolo)
 *     └─ NFe
 *         └─ infNFe [@_Id, @_versao]
 *             ├─ ide      (cUF, mod, nNF, dhEmi, tpNF, finNFe, tpAmb...)
 *             ├─ emit     (CNPJ, xNome, CRT)
 *             ├─ dest     (CNPJ|CPF, xNome)
 *             ├─ det[]    (prod, imposto.IBSCBS.gIBSCBS{vIBS, gCBS.vCBS})
 *             └─ total
 *                 ├─ ICMSTot (vNF — total "legado", sem IBS/CBS por fora)
 *                 └─ IBSCBSTot (gIBS.vIBS, gCBS.vCBS — totais do documento)
 *   nfeProc.protNFe.infProt (chNFe, cStat) — pode estar ausente se o XML
 *     foi baixado sem o protocolo de autorização anexado.
 *
 * O total "novo" do documento (com IBS/CBS somados por fora) fica em
 * total.vNFTot, quando presente; senão caímos para ICMSTot.vNF.
 */
export class ParserNFe implements IXmlParser {
  canParse(xml: string): boolean {
    return /<infNFe[\s>]/.test(xml) && /<mod>\s*55\s*<\/mod>/.test(xml)
  }

  parse(xml: string, sourceFilename: string, options?: ParseOptions): FiscalDocument {
    try {
      const parser = createXmlParser()
      const parsed = parser.parse(xml) as Record<string, unknown>

      const nfeProc = parsed.nfeProc as Record<string, unknown> | undefined
      const nfeRoot = (nfeProc?.NFe ?? parsed.NFe) as Record<string, unknown> | undefined
      const infNFe = nfeRoot?.infNFe as Record<string, unknown> | undefined

      if (!infNFe) {
        throw new Error('Elemento <infNFe> não encontrado — XML não é uma NF-e válida')
      }

      const ide = (infNFe.ide ?? {}) as Record<string, unknown>
      const emit = (infNFe.emit ?? {}) as Record<string, unknown>
      const dest = (infNFe.dest ?? {}) as Record<string, unknown>
      const total = (infNFe.total ?? {}) as Record<string, unknown>
      const icmsTot = (total.ICMSTot ?? {}) as Record<string, unknown>
      const ibsCbsTot = total.IBSCBSTot as Record<string, unknown> | undefined
      const infProt = getIn(nfeProc, ['protNFe', 'infProt']) as Record<string, unknown> | undefined

      const accessKey =
        getText(infProt, ['chNFe']) ||
        stripNFePrefix(getText(infNFe, ['@_Id']))

      if (!accessKey || accessKey.length !== 44) {
        throw new Error(`Chave de acesso ausente ou inválida ("${accessKey}")`)
      }

      const issuerDoc = getText(emit, ['CNPJ']) || getText(emit, ['CPF'])
      const receiverDoc = getText(dest, ['CNPJ']) || getText(dest, ['CPF'])

      const direction = resolveDirection(getText(ide, ['tpNF']), receiverDoc, options)

      const detList = ensureArray(infNFe.det as unknown)
      const items: FiscalItem[] = detList.map((det) => parseItem(det as Record<string, unknown>, direction))

      const vIBSTotal = resolveDocumentTotal(
        toNumber(getIn(ibsCbsTot, ['gIBS', 'vIBS'])),
        items.map((i) => i.rtc.vIBS)
      )
      const vCBSTotal = resolveDocumentTotal(
        toNumber(getIn(ibsCbsTot, ['gCBS', 'vCBS'])),
        items.map((i) => i.rtc.vCBS)
      )

      const totals: FiscalDocumentTotals = {
        vIBS: vIBSTotal,
        vCBS: vCBSTotal,
      }

      const totalValue = toNumber(total.vNFTot) ?? toNumberOrZero(icmsTot.vNF)

      return {
        access_key: accessKey,
        document_type: 'NFE',
        version: getText(infNFe, ['@_versao']) || '4.00',
        issue_date: getText(ide, ['dhEmi']),
        purpose: mapFinNFe(getText(ide, ['finNFe'])),
        tax_regime: mapCRT(getText(emit, ['CRT'])),
        direction,
        issuer: { cnpj_cpf: issuerDoc, name: getText(emit, ['xNome']) },
        receiver: { cnpj_cpf: receiverDoc, name: getText(dest, ['xNome']) },
        total_value: totalValue,
        totals,
        items,
        status: mapCStat(getText(infProt, ['cStat'])),
        source_filename: sourceFilename,
        raw_xml: xml,
      }
    } catch (err) {
      if (err instanceof FiscalParsingError) throw err
      const message = err instanceof Error ? err.message : String(err)
      throw new FiscalParsingError(`Falha ao processar NF-e: ${message}`, sourceFilename, err)
    }
  }
}

// ---------------------------------------------------------------------------
// Helpers (exportados para reuso pelo ParserNFCe, que compartilha o mesmo
// schema base — NFC-e é o mesmo layout de NF-e com mod=65).
// ---------------------------------------------------------------------------

export function stripNFePrefix(id: string): string {
  // O atributo Id de infNFe vem como "NFe" + 44 dígitos da chave de acesso.
  return id.replace(/^NFe/, '')
}

export function resolveDirection(
  tpNF: string,
  receiverDoc: string,
  options?: ParseOptions
): DocumentDirection {
  if (options?.companyCnpj) {
    return receiverDoc === options.companyCnpj ? 'INBOUND' : 'OUTBOUND'
  }
  // Sem o CNPJ raiz ainda detectado: usa-se tpNF como melhor palpite.
  // tpNF: 0 = entrada, 1 = saída (do ponto de vista de quem emitiu o XML).
  // TaxAnalyzerService.classifyDirections() corrige isso depois que o
  // CNPJ raiz da empresa analisada for detectado no lote inteiro.
  return tpNF === '0' ? 'INBOUND' : 'OUTBOUND'
}

export function parseItem(det: Record<string, unknown>, direction: DocumentDirection): FiscalItem {
  const prod = (det.prod ?? {}) as Record<string, unknown>
  const imposto = (det.imposto ?? {}) as Record<string, unknown>
  const ibscbs = imposto.IBSCBS as Record<string, unknown> | undefined
  const gibscbs = ibscbs?.gIBSCBS as Record<string, unknown> | undefined

  let vIBS = toNumber(gibscbs?.vIBS)
  if (vIBS === undefined && gibscbs) {
    const vIBSUF = toNumber(getIn(gibscbs, ['gIBSUF', 'vIBSUF']))
    const vIBSMun = toNumber(getIn(gibscbs, ['gIBSMun', 'vIBSMun']))
    if (vIBSUF !== undefined || vIBSMun !== undefined) {
      vIBS = (vIBSUF ?? 0) + (vIBSMun ?? 0)
    }
  }
  const vCBS = toNumber(getIn(gibscbs, ['gCBS', 'vCBS']))

  const grossValue = toNumberOrZero(prod.vProd)
  const discount = toNumberOrZero(prod.vDesc)

  const hasRtc = (vIBS ?? 0) > 0 || (vCBS ?? 0) > 0

  return {
    item_number: toNumberOrZero(det['@_nItem']),
    description: getText(prod, ['xProd']),
    cfop: getText(prod, ['CFOP']),
    ncm: getText(prod, ['NCM']),
    gross_value: grossValue,
    net_value: grossValue - discount,
    rtc: { vIBS, vCBS },
    rtc_impact: !hasRtc ? 'NONE' : direction === 'INBOUND' ? 'CREDIT' : 'DEBIT',
  }
}

/**
 * Prefere o total declarado no documento (mais confiável); cai para a soma
 * dos itens apenas se o grupo IBSCBSTot não existir no XML. Retorna
 * undefined (não 0) quando não há nenhuma informação de IBS/CBS — sinal
 * importante para RF-03 (conformidade).
 */
export function resolveDocumentTotal(
  declaredTotal: number | undefined,
  itemValues: Array<number | undefined>
): number | undefined {
  if (declaredTotal !== undefined) return declaredTotal
  const known = itemValues.filter((v): v is number => v !== undefined)
  if (known.length === 0) return undefined
  return known.reduce((acc, v) => acc + v, 0)
}

export function mapFinNFe(finNFe: string): DocumentPurpose {
  switch (finNFe) {
    case '2':
      return 'COMPLEMENTAR'
    case '3':
      return 'AJUSTE'
    case '4':
      return 'DEVOLUCAO'
    case '1':
    default:
      return 'NORMAL'
  }
}

export function mapCRT(crt: string): TaxRegime {
  // CRT (Código de Regime Tributário): 1 = Simples Nacional,
  // 2 = Simples Nacional - excesso de sublimite, 3 = Regime Normal (RPA).
  // MEI não tem CRT próprio no schema da NF-e (normalmente aparece como
  // CRT=1) — não é possível diferenciar MEI de Simples Nacional comum só
  // pelo XML; ambos retornam SIMPLES_NACIONAL aqui.
  if (crt === '3') return 'RPA'
  if (crt === '1' || crt === '2') return 'SIMPLES_NACIONAL'
  // CRT ausente/não reconhecido: assume-se RPA por ser a hipótese mais
  // conservadora para a checagem de conformidade (RF-03.1) — é preferível
  // sinalizar um possível problema a deixar passar silenciosamente.
  return 'RPA'
}

export function mapCStat(cStat: string): DocumentStatus {
  if (!cStat) return 'VALID' // sem protocolo embutido: assume-se válido
  if (cStat === '100' || cStat === '150') return 'VALID'
  if (['101', '135', '151', '156'].includes(cStat)) return 'CANCELLED'
  return 'DENIED'
}
