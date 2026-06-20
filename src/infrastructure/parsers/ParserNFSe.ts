import type { IXmlParser, ParseOptions } from './IXmlParser'
import { FiscalDocument, FiscalDocumentTotals, FiscalItem, FiscalParsingError } from '@/domain/models/FiscalDocument'
import { getIn, getText, toNumber, toNumberOrZero, createXmlParser } from './xmlUtils'
import { resolveDirection, resolveDocumentTotal, mapCStat } from './ParserNFe'

/**
 * Parser de NFS-e — suporta os dois padrões reais em uso no Brasil:
 *
 * 1. ABRASF 2.01 (`CompNfse > Nfse > InfNfse`) — confirmado com XML real
 *    autorizado em produção (maio/2026). É o formato que a grande maioria
 *    dos municípios ainda usa hoje, e **normalmente não tem IBS/CBS** —
 *    só ISS. Isso é esperado nesta fase de transição, não um erro.
 *
 * 2. Padrão nacional novo (`NFSe > infNFSe`, NT 002/2025) — ainda em
 *    adoção gradual pelos municípios. Mantido como fallback porque o
 *    Portal Nacional de NFS-e eventualmente substitui o ABRASF, mas
 *    **esse caminho continua não validado com XML real** — ver aviso
 *    mais abaixo.
 *
 * Estrutura ABRASF confirmada:
 *   CompNfse
 *     └─ Nfse [@versao]
 *         └─ InfNfse [@Id]                  ← identificador único (NÃO é
 *             │                                chave de 44 dígitos como
 *             │                                NF-e/CT-e — é alfanumérico)
 *             ├─ Numero, CodigoVerificacao, DataEmissao
 *             ├─ ValoresNfse { BaseCalculo, Aliquota, ValorIss, ValorLiquidoNfse }
 *             ├─ PrestadorServico.IdentificacaoPrestador.CpfCnpj.{Cnpj|Cpf}
 *             └─ DeclaracaoPrestacaoServico.InfDeclaracaoPrestacaoServico
 *                 ├─ Servico.{Valores.ValorServicos, Discriminacao,
 *                 │           ItemListaServico, CodigoTributacaoMunicipio}
 *                 ├─ Tomador.IdentificacaoTomador.CpfCnpj.{Cnpj|Cpf}
 *                 └─ OptanteSimplesNacional  ← "1"=Simples, "2"=não optante
 *                                              (mapeamento direto e confiável
 *                                              de regime, ao contrário do
 *                                              CRT da NF-e)
 *
 * Não há um campo equivalente a cStat (status de autorização/cancelamento)
 * dentro de um CompNfse normal — cancelamento costuma vir como um evento/
 * documento separado (NfseCancelamento), fora do escopo deste parser.
 * Por isso todo CompNfse processado aqui é tratado como VALID.
 */
export class ParserNFSe implements IXmlParser {
  canParse(xml: string): boolean {
    return /<infnfse[\s>]/i.test(xml)
  }

  parse(xml: string, sourceFilename: string, options?: ParseOptions): FiscalDocument {
    try {
      const parser = createXmlParser()
      const parsed = parser.parse(xml) as Record<string, unknown>

      const infNfseAbrasf = getIn(parsed, ['CompNfse', 'Nfse', 'InfNfse']) as Record<string, unknown> | undefined

      if (infNfseAbrasf) {
        return this.parseAbrasf(parsed, infNfseAbrasf, xml, sourceFilename, options)
      }

      const infNfseNacional = getIn(parsed, ['NFSe', 'infNFSe']) as Record<string, unknown> | undefined
      if (infNfseNacional) {
        return this.parseNacional(parsed, infNfseNacional, xml, sourceFilename, options)
      }

      throw new Error('Elemento InfNfse/infNFSe não encontrado — XML não é uma NFS-e reconhecida')
    } catch (err) {
      if (err instanceof FiscalParsingError) throw err
      const message = err instanceof Error ? err.message : String(err)
      throw new FiscalParsingError(`Falha ao processar NFS-e: ${message}`, sourceFilename, err)
    }
  }

  // ---------------------------------------------------------------------
  // ABRASF 2.01 — caminho principal, validado com XML real
  // ---------------------------------------------------------------------
  private parseAbrasf(
    root: Record<string, unknown>,
    infNfse: Record<string, unknown>,
    xml: string,
    sourceFilename: string,
    options?: ParseOptions
  ): FiscalDocument {
    const valoresNfse = (infNfse.ValoresNfse ?? {}) as Record<string, unknown>
    const prestador = (infNfse.PrestadorServico ?? {}) as Record<string, unknown>
    const declaracao = getIn(infNfse, ['DeclaracaoPrestacaoServico', 'InfDeclaracaoPrestacaoServico']) as
      | Record<string, unknown>
      | undefined
    const servico = (declaracao?.Servico ?? {}) as Record<string, unknown>
    const servicoValores = (servico.Valores ?? {}) as Record<string, unknown>
    const tomador = (declaracao?.Tomador ?? {}) as Record<string, unknown>

    const accessKey =
      getText(infNfse, ['@_Id']) ||
      `${getText(infNfse, ['Numero'])}-${getText(infNfse, ['CodigoVerificacao'])}`

    if (!accessKey || accessKey === '-') {
      throw new Error('Identificador da NFS-e (InfNfse/@Id ou Numero+CodigoVerificacao) ausente')
    }

    const issuerDoc = getCpfCnpj(getIn(prestador, ['IdentificacaoPrestador']))
    const receiverDoc = getCpfCnpj(getIn(tomador, ['IdentificacaoTomador']))

    // NFS-e em ABRASF não tem tpNF — é sempre uma prestação de serviço do
    // prestador para o tomador (saída do ponto de vista do prestador).
    const direction = resolveDirection('1', receiverDoc, options)

    const serviceValue = toNumber(servicoValores.ValorServicos) ?? toNumberOrZero(valoresNfse.BaseCalculo)

    // IBS/CBS ainda não fazem parte do schema ABRASF padrão — checamos
    // caminhos especulativos só para municípios que já tenham começado a
    // antecipar a adequação, sem assumir que vão existir.
    const ibscbsSpeculative =
      (getIn(servicoValores, ['IBSCBS', 'gIBSCBS']) as Record<string, unknown> | undefined) ??
      (getIn(infNfse, ['IBSCBS', 'gIBSCBS']) as Record<string, unknown> | undefined)
    const { vIBS, vCBS } = extractIbsCbs(ibscbsSpeculative)
    const hasRtc = (vIBS ?? 0) > 0 || (vCBS ?? 0) > 0

    // ItemListaServico é o código nacional de serviço (análogo ao CFOP em
    // espírito, não tecnicamente um CFOP) — usado aqui para que o
    // agrupamento por "CFOP" no relatório não jogue toda NFS-e na mesma
    // categoria "(sem CFOP)".
    const items: FiscalItem[] = [
      {
        item_number: 1,
        description: getText(servico, ['Discriminacao']) || 'Prestação de serviço',
        cfop: getText(servico, ['ItemListaServico']),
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

    const optanteSimples = getText(declaracao, ['OptanteSimplesNacional'])

    return {
      access_key: accessKey,
      document_type: 'NFSE',
      version: getText(getIn(root, ['CompNfse', 'Nfse']), ['@_versao']) || '2.01',
      issue_date: getText(infNfse, ['DataEmissao']),
      purpose: 'NORMAL',
      tax_regime: mapOptanteSimplesNacional(optanteSimples),
      direction,
      issuer: { cnpj_cpf: issuerDoc, name: getText(prestador, ['RazaoSocial']) },
      receiver: { cnpj_cpf: receiverDoc, name: getText(tomador, ['RazaoSocial']) },
      total_value: serviceValue,
      totals,
      items,
      status: 'VALID', // ABRASF não expõe cStat num CompNfse normal — ver nota no topo do arquivo
      source_filename: sourceFilename,
      raw_xml: xml,
    }
  }

  // ---------------------------------------------------------------------
  // Padrão nacional novo — fallback especulativo, NÃO validado com XML
  // real. Mantido só para não perder compatibilidade futura.
  // ---------------------------------------------------------------------
  private parseNacional(
    nfseRoot: Record<string, unknown>,
    infNFSe: Record<string, unknown>,
    xml: string,
    sourceFilename: string,
    options?: ParseOptions
  ): FiscalDocument {
    const root = (nfseRoot.NFSe ?? {}) as Record<string, unknown>
    const dps = getIn(infNFSe, ['DPS', 'infDPS']) as Record<string, unknown> | undefined
    const emit = (infNFSe.emit ?? dps?.prest ?? {}) as Record<string, unknown>
    const toma = (infNFSe.toma ?? dps?.toma ?? {}) as Record<string, unknown>
    const valores = (infNFSe.valores ?? {}) as Record<string, unknown>
    const ibscbs = infNFSe.IBSCBS as Record<string, unknown> | undefined
    const { vIBS, vCBS } = extractIbsCbs(ibscbs?.gIBSCBS as Record<string, unknown> | undefined)

    const accessKey = getText(infNFSe, ['@_Id']) || getText(infNFSe, ['chNFSe'])
    if (!accessKey) {
      throw new Error('Identificador da NFS-e (Id/chNFSe) ausente')
    }

    const issuerDoc = getText(emit, ['CNPJ']) || getText(emit, ['CPF'])
    const receiverDoc = getText(toma, ['CNPJ']) || getText(toma, ['CPF'])
    const direction = resolveDirection('1', receiverDoc, options)
    const serviceValue = toNumberOrZero(getIn(valores, ['vServPrest', 'vServ']))
    const hasRtc = (vIBS ?? 0) > 0 || (vCBS ?? 0) > 0
    const description = getText(dps, ['serv', 'cServ', 'xDescServ']) || 'Prestação de serviço'

    const items: FiscalItem[] = [
      {
        item_number: 1,
        description,
        cfop: '',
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

    return {
      access_key: accessKey,
      document_type: 'NFSE',
      version: getText(root, ['@_versao']) || '1.00',
      issue_date: getText(infNFSe, ['dhProc']) || getText(dps, ['dhEmi']),
      purpose: 'NORMAL',
      tax_regime: mapOptanteSimplesNacional(getText(emit, ['CRT']) === '1' ? '1' : '2'),
      direction,
      issuer: { cnpj_cpf: issuerDoc, name: getText(emit, ['xNome']) },
      receiver: { cnpj_cpf: receiverDoc, name: getText(toma, ['xNome']) },
      total_value: serviceValue,
      totals,
      items,
      status: mapCStat(getText(infNFSe, ['cStat'])),
      source_filename: sourceFilename,
      raw_xml: xml,
    }
  }
}

function getCpfCnpj(identificacao: unknown): string {
  return getText(identificacao, ['CpfCnpj', 'Cnpj']) || getText(identificacao, ['CpfCnpj', 'Cpf'])
}

function extractIbsCbs(gibscbs: Record<string, unknown> | undefined): { vIBS?: number; vCBS?: number } {
  if (!gibscbs) return { vIBS: undefined, vCBS: undefined }
  let vIBS = toNumber(gibscbs.vIBS)
  if (vIBS === undefined) {
    const vIBSUF = toNumber(getIn(gibscbs, ['gIBSUF', 'vIBSUF']))
    const vIBSMun = toNumber(getIn(gibscbs, ['gIBSMun', 'vIBSMun']))
    if (vIBSUF !== undefined || vIBSMun !== undefined) vIBS = (vIBSUF ?? 0) + (vIBSMun ?? 0)
  }
  const vCBS = toNumber(getIn(gibscbs, ['gCBS', 'vCBS']))
  return { vIBS, vCBS }
}

/**
 * OptanteSimplesNacional (ABRASF): "1" = optante pelo Simples Nacional,
 * "2" = não optante. Mapeamento direto — muito mais confiável que tentar
 * inferir regime a partir de CRT (que nem existe neste schema).
 */
function mapOptanteSimplesNacional(value: string): 'RPA' | 'SIMPLES_NACIONAL' | 'MEI' {
  if (value === '1') return 'SIMPLES_NACIONAL'
  if (value === '2') return 'RPA'
  // Ausente/não reconhecido: mesma hipótese conservadora usada nos outros
  // parsers (RPA, para não esconder uma possível inconformidade).
  return 'RPA'
}
