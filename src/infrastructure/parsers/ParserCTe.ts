import type { IXmlParser, ParseOptions } from './IXmlParser'
import { FiscalDocument, FiscalDocumentTotals, FiscalItem, FiscalParsingError, TaxRegime } from '@/domain/models/FiscalDocument'
import { createXmlParser, getIn, getText, toNumber, toNumberOrZero } from './xmlUtils'
import { resolveDirection, resolveDocumentTotal, mapCStat } from './ParserNFe'

/**
 * Parser de CT-e (Conhecimento de Transporte Eletrônico), modelo 57/67,
 * versão 4.00 — estrutura confirmada com XML real autorizado em produção
 * (maio/2026, emitente do Simples Nacional). A mesma estrutura vale para
 * Lucro Presumido/Real — só mudam `emit.CRT` e a presença (ou não) do
 * grupo `IBSCBS` dentro de `imp`.
 *
 * Duas correções importantes em relação à primeira versão especulativa
 * deste parser (baseada só em documentação pública, sem XML real):
 *
 *   1. O grupo de impostos chama-se `<imp>`, **não** `<imposto>` como na
 *      NF-e. Eram nomes diferentes — a versão anterior procurava no
 *      campo errado e silenciosamente nunca encontrava nada.
 *   2. O CT-e tem até 4 partes possíveis (emitente, remetente,
 *      destinatário, e o tomador do serviço — quem efetivamente paga o
 *      frete, indicado pelo grupo `toma3`/`toma4`). O tomador **nem
 *      sempre é o destinatário da carga**: pode ser o remetente,
 *      expedidor, recebedor, ou uma quinta pessoa via `toma4`. Para fins
 *      de apuração (créditoa/débito de quem efetivamente contratou o
 *      serviço), `receiver` neste parser representa o TOMADOR, resolvido
 *      a partir de `toma3.toma` (0=remetente, 1=expedidor, 2=recebedor,
 *      3=destinatário) ou `toma4` — não necessariamente `dest`.
 *
 * Estrutura confirmada:
 *   cteProc
 *     └─ CTe
 *         └─ infCte [@_Id, @_versao]
 *             ├─ ide { CFOP, mod, nCT, dhEmi, tpCTe, toma3.toma | toma4 }
 *             ├─ emit { CNPJ, xNome, CRT }
 *             ├─ rem  { CNPJ, xNome }      ← remetente da carga
 *             ├─ dest { CNPJ, xNome }      ← destinatário da carga
 *             ├─ vPrest { vTPrest, vRec }
 *             └─ imp
 *                 ├─ ICMS.ICMSSN { CST, indSN }      ← Simples Nacional (sem IBS/CBS)
 *                 └─ IBSCBS.gIBSCBS { vIBS, gCBS.vCBS } ← quando presente (RPA)
 *   cteProc.protCTe.infProt { chCTe, cStat }
 *
 * Igual à NFS-e: em maio/2026 é comum um CT-e **não ter o grupo IBSCBS**
 * mesmo de emitentes RPA, dependendo da implementação do emissor — não é
 * necessariamente um erro de preenchimento. `totals.vIBS/vCBS` ficam
 * `undefined` (não 0) nesse caso, mesma convenção dos outros parsers.
 *
 * NÃO testado com XML real: o caminho `toma4` (tomador como quinta
 * pessoa) e os códigos `toma3=1` (expedidor) e `toma3=2` (recebedor),
 * que não têm grupo próprio no FiscalDocument — caem no destinatário
 * como aproximação razoável até haver uma fixture real desses casos.
 */
export class ParserCTe implements IXmlParser {
  canParse(xml: string): boolean {
    return /<infCte[\s>]/.test(xml)
  }

  parse(xml: string, sourceFilename: string, options?: ParseOptions): FiscalDocument {
    try {
      const parser = createXmlParser()
      const parsed = parser.parse(xml) as Record<string, unknown>

      const cteProc = parsed.cteProc as Record<string, unknown> | undefined
      const cteRoot = (cteProc?.CTe ?? parsed.CTe) as Record<string, unknown> | undefined
      const infCte = cteRoot?.infCte as Record<string, unknown> | undefined

      if (!infCte) {
        throw new Error('Elemento <infCte> não encontrado — XML não é um CT-e válido')
      }

      const ide = (infCte.ide ?? {}) as Record<string, unknown>
      const emit = (infCte.emit ?? {}) as Record<string, unknown>
      const rem = (infCte.rem ?? {}) as Record<string, unknown>
      const dest = (infCte.dest ?? {}) as Record<string, unknown>
      const vPrest = (infCte.vPrest ?? {}) as Record<string, unknown>
      const imp = (infCte.imp ?? {}) as Record<string, unknown> // "imp", não "imposto"
      const ibscbs = imp.IBSCBS as Record<string, unknown> | undefined
      const gibscbs = ibscbs?.gIBSCBS as Record<string, unknown> | undefined
      const infProt = getIn(cteProc, ['protCTe', 'infProt']) as Record<string, unknown> | undefined

      const accessKey = getText(infProt, ['chCTe']) || getText(infCte, ['@_Id']).replace(/^CTe/, '')

      if (!accessKey || accessKey.length !== 44) {
        throw new Error(`Chave de acesso ausente ou inválida ("${accessKey}")`)
      }

      const issuerDoc = getText(emit, ['CNPJ']) || getText(emit, ['CPF'])
      const tomador = resolveTomador(ide, rem, dest)

      const direction = resolveDirection(getText(ide, ['tpCTe']), tomador.cnpj_cpf, options)

      const serviceValue = toNumberOrZero(vPrest.vTPrest)

      let vIBS = toNumber(gibscbs?.vIBS)
      if (vIBS === undefined && gibscbs) {
        const vIBSUF = toNumber(getIn(gibscbs, ['gIBSUF', 'vIBSUF']))
        const vIBSMun = toNumber(getIn(gibscbs, ['gIBSMun', 'vIBSMun']))
        if (vIBSUF !== undefined || vIBSMun !== undefined) {
          vIBS = (vIBSUF ?? 0) + (vIBSMun ?? 0)
        }
      }
      const vCBS = toNumber(getIn(gibscbs, ['gCBS', 'vCBS']))
      const hasRtc = (vIBS ?? 0) > 0 || (vCBS ?? 0) > 0

      const items: FiscalItem[] = [
        {
          item_number: 1,
          description: getText(ide, ['natOp']) || 'Prestação de serviço de transporte',
          cfop: getText(ide, ['CFOP']),
          ncm: '',
          gross_value: serviceValue,
          net_value: serviceValue,
          rtc: { vIBS, vCBS },
          rtc_impact: !hasRtc ? 'NONE' : direction === 'INBOUND' ? 'CREDIT' : 'DEBIT',
        },
      ]

      const totals: FiscalDocumentTotals = {
        vIBS: resolveDocumentTotal(vIBS, [vIBS]),
        vCBS: resolveDocumentTotal(vCBS, [vCBS]),
      }

      // vTotDFe só é exigido quando o grupo IBSCBS está presente (NT
      // Reforma Tributária do CT-e) — por isso, sem IBSCBS, é normal este
      // campo nem aparecer no XML. Sem ele, total_value = vTPrest puro.
      const totalValue = toNumber(infCte.vTotDFe) ?? serviceValue + (vIBS ?? 0) + (vCBS ?? 0)

      return {
        access_key: accessKey,
        document_type: 'CTE',
        version: getText(infCte, ['@_versao']) || '4.00',
        issue_date: getText(ide, ['dhEmi']),
        purpose: 'NORMAL',
        tax_regime: mapCRTCte(getText(emit, ['CRT'])),
        direction,
        issuer: { cnpj_cpf: issuerDoc, name: getText(emit, ['xNome']) },
        receiver: tomador,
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
      throw new FiscalParsingError(`Falha ao processar CT-e: ${message}`, sourceFilename, err)
    }
  }
}

interface Party {
  cnpj_cpf: string
  name: string
}

function partyFrom(node: Record<string, unknown> | undefined): Party {
  return {
    cnpj_cpf: getText(node, ['CNPJ']) || getText(node, ['CPF']),
    name: getText(node, ['xNome']),
  }
}

/**
 * Resolve o tomador do serviço (quem paga o frete) a partir de
 * ide.toma3.toma (0=remetente, 1=expedidor, 2=recebedor, 3=destinatário)
 * ou ide.toma4 (tomador é uma quinta pessoa, com CNPJ/CPF próprio).
 * expedidor/recebedor não têm grupo dedicado no FiscalDocument — caem no
 * destinatário como melhor aproximação disponível.
 */
function resolveTomador(
  ide: Record<string, unknown>,
  rem: Record<string, unknown>,
  dest: Record<string, unknown>
): Party {
  const toma3 = getText(ide, ['toma3', 'toma'])
  if (toma3 === '0') return partyFrom(rem)
  if (toma3 === '3') return partyFrom(dest)
  if (toma3 === '1' || toma3 === '2') return partyFrom(dest)

  const toma4 = getIn(ide, ['toma4']) as Record<string, unknown> | undefined
  if (toma4) return partyFrom(toma4)

  return partyFrom(dest)
}

/**
 * CRT no CT-e: confirmado com XML real que CRT=1 é usado para Simples
 * Nacional (igual à NF-e). A hipótese de CRT=4 para MEI vem só de
 * documentação pública, não confirmada com fixture real ainda.
 */
function mapCRTCte(crt: string): TaxRegime {
  if (crt === '3') return 'RPA'
  if (crt === '4') return 'MEI'
  if (crt === '1' || crt === '2') return 'SIMPLES_NACIONAL'
  return 'RPA'
}
