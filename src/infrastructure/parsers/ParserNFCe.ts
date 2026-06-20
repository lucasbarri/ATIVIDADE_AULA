import type { IXmlParser, ParseOptions } from './IXmlParser'
import { FiscalDocument, FiscalDocumentTotals, FiscalItem, FiscalParsingError } from '@/domain/models/FiscalDocument'
import { createXmlParser, ensureArray, getIn, getText, toNumber, toNumberOrZero } from './xmlUtils'
import {
  stripNFePrefix,
  resolveDirection,
  parseItem,
  resolveDocumentTotal,
  mapFinNFe,
  mapCRT,
  mapCStat,
} from './ParserNFe'

/**
 * Parser de NFC-e (modelo 65) — varejo/B2C (RF-01.2).
 *
 * NFC-e usa exatamente o mesmo schema XML da NF-e (mesmo namespace
 * portalfiscal.inf.br/nfe, mesma estrutura infNFe/ide/emit/dest/det/total),
 * diferenciando-se apenas pelo valor de <mod> (65 em vez de 55) e por
 * características de uso:
 *
 *   - <dest> costuma estar ausente ou ser minimalista em venda ao
 *     consumidor final não identificado (sem CNPJ/CPF) — RF-03 e a
 *     análise de perfil B2B/B2C (RF-05.4) dependem dessa distinção.
 *   - <indPres> normalmente indica operação presencial.
 *
 * Por isso reaproveitamos todos os helpers de extração do ParserNFe —
 * duplicar essa lógica entre os dois parsers criaria dois lugares para
 * divergir silenciosamente sobre a mesma estrutura de schema.
 */
export class ParserNFCe implements IXmlParser {
  canParse(xml: string): boolean {
    return /<infNFe[\s>]/.test(xml) && /<mod>\s*65\s*<\/mod>/.test(xml)
  }

  parse(xml: string, sourceFilename: string, options?: ParseOptions): FiscalDocument {
    try {
      const parser = createXmlParser()
      const parsed = parser.parse(xml) as Record<string, unknown>

      const nfeProc = parsed.nfeProc as Record<string, unknown> | undefined
      const nfeRoot = (nfeProc?.NFe ?? parsed.NFe) as Record<string, unknown> | undefined
      const infNFe = nfeRoot?.infNFe as Record<string, unknown> | undefined

      if (!infNFe) {
        throw new Error('Elemento <infNFe> não encontrado — XML não é uma NFC-e válida')
      }

      const ide = (infNFe.ide ?? {}) as Record<string, unknown>
      const emit = (infNFe.emit ?? {}) as Record<string, unknown>
      const dest = (infNFe.dest ?? {}) as Record<string, unknown>
      const total = (infNFe.total ?? {}) as Record<string, unknown>
      const icmsTot = (total.ICMSTot ?? {}) as Record<string, unknown>
      const ibsCbsTot = total.IBSCBSTot as Record<string, unknown> | undefined
      const infProt = getIn(nfeProc, ['protNFe', 'infProt']) as Record<string, unknown> | undefined

      const accessKey = getText(infProt, ['chNFe']) || stripNFePrefix(getText(infNFe, ['@_Id']))

      if (!accessKey || accessKey.length !== 44) {
        throw new Error(`Chave de acesso ausente ou inválida ("${accessKey}")`)
      }

      // Consumidor final pode não ser identificado: CNPJ/CPF/nome ficam
      // vazios nesse caso (não é um erro de parsing).
      const issuerDoc = getText(emit, ['CNPJ']) || getText(emit, ['CPF'])
      const receiverDoc = getText(dest, ['CNPJ']) || getText(dest, ['CPF'])

      // NFC-e é, por natureza, quase sempre uma venda (saída) da empresa
      // emitente para o consumidor final — diferente da NF-e, onde o lote
      // mistura compras e vendas. Ainda assim respeitamos tpNF/companyCnpj
      // pela mesma lógica, para o caso raro de NFC-e de devolução.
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

      const totals: FiscalDocumentTotals = { vIBS: vIBSTotal, vCBS: vCBSTotal }
      const totalValue = toNumber(total.vNFTot) ?? toNumberOrZero(icmsTot.vNF)

      return {
        access_key: accessKey,
        document_type: 'NFCE',
        version: getText(infNFe, ['@_versao']) || '4.00',
        issue_date: getText(ide, ['dhEmi']),
        purpose: mapFinNFe(getText(ide, ['finNFe'])),
        tax_regime: mapCRT(getText(emit, ['CRT'])),
        direction,
        issuer: { cnpj_cpf: issuerDoc, name: getText(emit, ['xNome']) },
        receiver: {
          cnpj_cpf: receiverDoc,
          name: getText(dest, ['xNome']) || 'CONSUMIDOR NÃO IDENTIFICADO',
        },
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
      throw new FiscalParsingError(`Falha ao processar NFC-e: ${message}`, sourceFilename, err)
    }
  }
}
