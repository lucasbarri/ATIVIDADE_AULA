import { describe, it, expect } from 'vitest'
import type { FiscalDocument, FiscalItem } from '@/domain/models/FiscalDocument'
import {
  calculateApuracao,
  groupByCfop,
  groupByPeriod,
  groupByDocumentType,
  getInconformes,
  detectCompanyCnpj,
  classifyDirections,
} from '@/application/services/TaxAnalyzerService'
import { ParserFactory } from '@/infrastructure/parsers/ParserFactory'
import { loadFixture } from '../helpers/loadFixture'

/**
 * Factory de FiscalDocument sintético — usada para testar a lógica pura
 * do TaxAnalyzerService com controle total sobre os números esperados,
 * sem depender de parsing de XML real para cada cenário.
 */
function makeItem(overrides: Partial<FiscalItem> = {}): FiscalItem {
  return {
    item_number: 1,
    description: 'Item de teste',
    cfop: '5102',
    ncm: '00000000',
    gross_value: 1000,
    net_value: 1000,
    rtc: { vIBS: 1, vCBS: 9 },
    rtc_impact: 'DEBIT',
    ...overrides,
  }
}

function makeDoc(overrides: Partial<FiscalDocument> = {}): FiscalDocument {
  return {
    access_key: '0'.repeat(44),
    document_type: 'NFE',
    version: '4.00',
    issue_date: '2026-05-01T10:00:00-03:00',
    purpose: 'NORMAL',
    tax_regime: 'RPA',
    direction: 'OUTBOUND',
    issuer: { cnpj_cpf: '11111111000100', name: 'Emitente Teste' },
    receiver: { cnpj_cpf: '22222222000100', name: 'Destinatário Teste' },
    total_value: 1000,
    totals: { vIBS: 1, vCBS: 9 },
    items: [makeItem()],
    status: 'VALID',
    source_filename: 'teste.xml',
    raw_xml: '<x/>',
    ...overrides,
  }
}

describe('TaxAnalyzerService', () => {
  describe('calculateApuracao', () => {
    it('calcula crédito (entradas) e débito (saídas) separadamente', () => {
      const docs = [
        makeDoc({ direction: 'INBOUND', total_value: 10000, totals: { vIBS: 10, vCBS: 90 } }),
        makeDoc({ direction: 'OUTBOUND', total_value: 5000, totals: { vIBS: 5, vCBS: 45 } }),
      ]
      const result = calculateApuracao(docs)

      expect(result.credito).toBe(100) // 10 + 90
      expect(result.debito).toBe(50) // 5 + 45
      expect(result.saldo).toBe(50)
      expect(result.entradas).toBe(10000)
      expect(result.saidas).toBe(5000)
    })

    it('calcula os índices percentuais conforme RF-02.4', () => {
      const docs = [
        makeDoc({ direction: 'INBOUND', total_value: 10000, totals: { vIBS: 10, vCBS: 90 } }),
        makeDoc({ direction: 'OUTBOUND', total_value: 5000, totals: { vIBS: 5, vCBS: 45 } }),
      ]
      const result = calculateApuracao(docs)

      expect(result.creditRate).toBeCloseTo(100 / 10000)
      expect(result.debitRate).toBeCloseTo(50 / 5000)
      // ADR registrado no ROADMAP: balanceRate usa saídas como base, não o total.
      expect(result.balanceRate).toBeCloseTo(50 / 5000)
    })

    it('ignora documentos cancelados e denegados', () => {
      const docs = [
        makeDoc({ direction: 'INBOUND', status: 'VALID', totals: { vIBS: 10, vCBS: 0 } }),
        makeDoc({ direction: 'INBOUND', status: 'CANCELLED', totals: { vIBS: 999, vCBS: 0 } }),
        makeDoc({ direction: 'INBOUND', status: 'DENIED', totals: { vIBS: 999, vCBS: 0 } }),
      ]
      const result = calculateApuracao(docs)
      expect(result.credito).toBe(10)
      expect(result.documentCount).toBe(1)
    })

    it('trata totals.vIBS/vCBS ausentes (undefined) como zero na soma', () => {
      const docs = [makeDoc({ direction: 'INBOUND', totals: {} })]
      const result = calculateApuracao(docs)
      expect(result.credito).toBe(0)
    })

    it('retorna posição CREDORA quando saldo > 0', () => {
      const docs = [makeDoc({ direction: 'INBOUND', totals: { vIBS: 100, vCBS: 0 } })]
      expect(calculateApuracao(docs).position).toBe('CREDORA')
    })

    it('retorna posição DEVEDORA quando saldo < 0', () => {
      const docs = [makeDoc({ direction: 'OUTBOUND', totals: { vIBS: 100, vCBS: 0 } })]
      expect(calculateApuracao(docs).position).toBe('DEVEDORA')
    })

    it('retorna posição NEUTRA e índices zerados para lote vazio', () => {
      const result = calculateApuracao([])
      expect(result.position).toBe('NEUTRA')
      expect(result.creditRate).toBe(0)
      expect(result.debitRate).toBe(0)
      expect(result.balanceRate).toBe(0)
    })
  })

  describe('groupByCfop', () => {
    it('agrupa crédito e débito por CFOP individualmente', () => {
      const docs = [
        makeDoc({
          direction: 'INBOUND',
          items: [makeItem({ cfop: '1102', rtc: { vIBS: 10, vCBS: 90 } })],
        }),
        makeDoc({
          direction: 'OUTBOUND',
          items: [makeItem({ cfop: '5102', rtc: { vIBS: 5, vCBS: 45 } })],
        }),
        makeDoc({
          direction: 'OUTBOUND',
          items: [makeItem({ cfop: '5102', rtc: { vIBS: 5, vCBS: 45 } })],
        }),
      ]
      const groups = groupByCfop(docs)

      const cfop1102 = groups.find((g) => g.cfop === '1102')!
      const cfop5102 = groups.find((g) => g.cfop === '5102')!

      expect(cfop1102.credito).toBe(100)
      expect(cfop1102.debito).toBe(0)
      expect(cfop5102.debito).toBe(100) // (5+45) * 2 docs
      expect(cfop5102.itemCount).toBe(2)
    })

    it('ordena por valor total (crédito+débito) decrescente', () => {
      const docs = [
        makeDoc({ items: [makeItem({ cfop: 'A', rtc: { vIBS: 1, vCBS: 0 } })] }),
        makeDoc({ items: [makeItem({ cfop: 'B', rtc: { vIBS: 100, vCBS: 0 } })] }),
      ]
      const groups = groupByCfop(docs)
      expect(groups[0].cfop).toBe('B')
    })

    it('usa "(sem CFOP)" para itens sem CFOP declarado (ex.: NFS-e)', () => {
      const docs = [makeDoc({ items: [makeItem({ cfop: '' })] })]
      const groups = groupByCfop(docs)
      expect(groups[0].cfop).toBe('(sem CFOP)')
    })
  })

  describe('groupByPeriod', () => {
    const docs = [
      makeDoc({ issue_date: '2026-01-15T10:00:00-03:00', direction: 'INBOUND', totals: { vIBS: 100, vCBS: 0 }, total_value: 1000 }),
      makeDoc({ issue_date: '2026-01-20T10:00:00-03:00', direction: 'OUTBOUND', totals: { vIBS: 30, vCBS: 0 }, total_value: 500 }),
      makeDoc({ issue_date: '2026-02-05T10:00:00-03:00', direction: 'INBOUND', totals: { vIBS: 50, vCBS: 0 }, total_value: 800 }),
    ]

    it('agrupa por mês e calcula saldo de cada período', () => {
      const periods = groupByPeriod(docs, 'MONTH')
      expect(periods).toHaveLength(2)
      expect(periods[0].periodKey).toBe('2026-01')
      expect(periods[0].credito).toBe(100)
      expect(periods[0].debito).toBe(30)
      expect(periods[0].saldo).toBe(70)
      expect(periods[0].label).toBe('Jan/26')
    })

    it('calcula o saldo acumulado progressivamente entre períodos', () => {
      const periods = groupByPeriod(docs, 'MONTH')
      expect(periods[0].saldoAcumulado).toBe(70) // jan: 70
      expect(periods[1].saldoAcumulado).toBe(120) // jan(70) + fev(50)
    })

    it('agrupa por trimestre quando solicitado', () => {
      const periods = groupByPeriod(docs, 'QUARTER')
      expect(periods).toHaveLength(1)
      expect(periods[0].periodKey).toBe('2026-Q1')
      expect(periods[0].label).toBe('1T/26')
    })

    it('retorna os períodos ordenados cronologicamente', () => {
      const shuffled = [docs[2], docs[0], docs[1]]
      const periods = groupByPeriod(shuffled, 'MONTH')
      expect(periods.map((p) => p.periodKey)).toEqual(['2026-01', '2026-02'])
    })
  })

  describe('groupByDocumentType', () => {
    it('separa entradas e saídas por tipo de documento', () => {
      const docs = [
        makeDoc({ document_type: 'NFE', direction: 'INBOUND', total_value: 1000, totals: { vIBS: 10, vCBS: 0 } }),
        makeDoc({ document_type: 'NFE', direction: 'OUTBOUND', total_value: 500, totals: { vIBS: 5, vCBS: 0 } }),
        makeDoc({ document_type: 'NFSE', direction: 'OUTBOUND', total_value: 300, totals: {} }),
      ]
      const summary = groupByDocumentType(docs)

      const nfe = summary.find((s) => s.document_type === 'NFE')!
      expect(nfe.countInbound).toBe(1)
      expect(nfe.countOutbound).toBe(1)
      expect(nfe.valueInbound).toBe(1000)
      expect(nfe.valueOutbound).toBe(500)
      expect(nfe.credito).toBe(10)
      expect(nfe.debito).toBe(5)

      const nfse = summary.find((s) => s.document_type === 'NFSE')!
      expect(nfse.countOutbound).toBe(1)
      expect(nfse.credito).toBe(0)
    })

    it('retorna apenas os tipos presentes no lote, na ordem NFE/NFCE/CTE/NFSE', () => {
      const docs = [makeDoc({ document_type: 'CTE' }), makeDoc({ document_type: 'NFE' })]
      const summary = groupByDocumentType(docs)
      expect(summary.map((s) => s.document_type)).toEqual(['NFE', 'CTE'])
    })

    it('ignora documentos cancelados/denegados', () => {
      const docs = [makeDoc({ document_type: 'NFE', status: 'CANCELLED' })]
      expect(groupByDocumentType(docs)).toHaveLength(0)
    })
  })

  describe('getInconformes', () => {
    it('identifica emitente RPA sem IBS/CBS destacado em 2026', () => {
      const docs = [
        makeDoc({ tax_regime: 'RPA', issue_date: '2026-03-01T00:00:00-03:00', totals: {} }),
      ]
      const result = getInconformes(docs)
      expect(result).toHaveLength(1)
      expect(result[0].reason).toMatch(/RPA/)
    })

    it('NÃO sinaliza Simples Nacional sem IBS/CBS (não obrigatório)', () => {
      const docs = [
        makeDoc({ tax_regime: 'SIMPLES_NACIONAL', issue_date: '2026-03-01T00:00:00-03:00', totals: {} }),
      ]
      expect(getInconformes(docs)).toHaveLength(0)
    })

    it('NÃO sinaliza RPA com IBS/CBS declarado como zero (operação imune/exemption)', () => {
      const docs = [
        makeDoc({ tax_regime: 'RPA', issue_date: '2026-03-01T00:00:00-03:00', totals: { vIBS: 0, vCBS: 0 } }),
      ]
      expect(getInconformes(docs)).toHaveLength(0)
    })

    it('NÃO sinaliza documentos cancelados/denegados', () => {
      const docs = [
        makeDoc({ tax_regime: 'RPA', issue_date: '2026-03-01T00:00:00-03:00', totals: {}, status: 'CANCELLED' }),
      ]
      expect(getInconformes(docs)).toHaveLength(0)
    })

    it('NÃO sinaliza documentos anteriores a 2026 (obrigatoriedade ainda não vigente)', () => {
      const docs = [
        makeDoc({ tax_regime: 'RPA', issue_date: '2025-12-01T00:00:00-03:00', totals: {} }),
      ]
      expect(getInconformes(docs)).toHaveLength(0)
    })

    it('NÃO sinaliza NFS-e RPA sem IBS/CBS (adoção municipal ainda desigual em 2026)', () => {
      const docs = [
        makeDoc({
          document_type: 'NFSE',
          tax_regime: 'RPA',
          issue_date: '2026-06-01T00:00:00-03:00',
          totals: {},
        }),
      ]
      expect(getInconformes(docs)).toHaveLength(0)
    })
  })

  describe('detectCompanyCnpj', () => {
    it('retorna o CNPJ raiz (8 dígitos) mais frequente no lote', () => {
      const docs = [
        makeDoc({ issuer: { cnpj_cpf: '11111111000100', name: 'A' }, receiver: { cnpj_cpf: '99999999000100', name: 'Empresa' } }),
        makeDoc({ issuer: { cnpj_cpf: '22222222000100', name: 'B' }, receiver: { cnpj_cpf: '99999999000200', name: 'Empresa filial' } }),
        makeDoc({ issuer: { cnpj_cpf: '99999999000100', name: 'Empresa' }, receiver: { cnpj_cpf: '33333333000100', name: 'C' } }),
      ]
      // raiz "99999999" aparece 3x (duas vezes como receiver com filiais
      // diferentes + uma vez como issuer) — deve vencer.
      expect(detectCompanyCnpj(docs)).toBe('99999999')
    })

    it('ignora CPFs (11 dígitos) na contagem', () => {
      const docs = [
        makeDoc({ receiver: { cnpj_cpf: '11122233344', name: 'Pessoa física' } }),
        makeDoc({ receiver: { cnpj_cpf: '55555555000100', name: 'Empresa' } }),
      ]
      expect(detectCompanyCnpj(docs)).toBe('55555555')
    })

    it('retorna undefined para lote vazio', () => {
      expect(detectCompanyCnpj([])).toBeUndefined()
    })
  })

  describe('classifyDirections', () => {
    it('reclassifica como INBOUND quando o destinatário bate com o CNPJ raiz', () => {
      const docs = [
        makeDoc({
          direction: 'OUTBOUND', // palpite inicial errado
          issuer: { cnpj_cpf: '11111111000100', name: 'Fornecedor' },
          receiver: { cnpj_cpf: '99999999000200', name: 'Empresa filial' },
        }),
      ]
      const result = classifyDirections(docs, '99999999')
      expect(result[0].direction).toBe('INBOUND')
    })

    it('reclassifica como OUTBOUND quando o emitente bate com o CNPJ raiz', () => {
      const docs = [
        makeDoc({
          direction: 'INBOUND', // palpite inicial errado
          issuer: { cnpj_cpf: '99999999000100', name: 'Empresa' },
          receiver: { cnpj_cpf: '22222222000100', name: 'Cliente' },
        }),
      ]
      const result = classifyDirections(docs, '99999999')
      expect(result[0].direction).toBe('OUTBOUND')
    })

    it('recalcula rtc_impact dos itens quando a direção muda', () => {
      const docs = [
        makeDoc({
          direction: 'OUTBOUND',
          issuer: { cnpj_cpf: '11111111000100', name: 'Fornecedor' },
          receiver: { cnpj_cpf: '99999999000200', name: 'Empresa' },
          items: [makeItem({ rtc: { vIBS: 1, vCBS: 9 }, rtc_impact: 'DEBIT' })],
        }),
      ]
      const result = classifyDirections(docs, '99999999')
      expect(result[0].items[0].rtc_impact).toBe('CREDIT')
    })

    it('mantém a direção original quando nem emitente nem destinatário batem', () => {
      const docs = [
        makeDoc({
          direction: 'OUTBOUND',
          issuer: { cnpj_cpf: '11111111000100', name: 'A' },
          receiver: { cnpj_cpf: '22222222000100', name: 'B' },
        }),
      ]
      const result = classifyDirections(docs, '99999999')
      expect(result[0].direction).toBe('OUTBOUND')
    })
  })

  describe('integração — lote real (NF-e + NFC-e + CT-e + NFS-e) via ParserFactory', () => {
    const factory = new ParserFactory()
    const files = [
      'nfe/nfe_rpa_com_ibs.xml',
      'nfe/nfe_simples_sem_ibs.xml',
      'nfe/nfe_interestadual_ibs.xml',
      'cte/cte_simples_toma_destinatario.xml',
    ]
    const rawDocs = files.map((f) => {
      const xml = loadFixture(f)
      return factory.getParserForXml(xml).parse(xml, f)
    })

    it('detecta o CNPJ raiz da empresa compradora (destinatária em todos os docs)', () => {
      // "Comprador Exemplo Comercio LTDA" aparece como destinatário nos 4
      // documentos do lote — deve ser detectado como a empresa raiz.
      expect(detectCompanyCnpj(rawDocs)).toBe('44555666')
    })

    it('classifica todos os documentos como INBOUND (compras da empresa)', () => {
      const companyRoot = detectCompanyCnpj(rawDocs)!
      const classified = classifyDirections(rawDocs, companyRoot)
      expect(classified.every((d) => d.direction === 'INBOUND')).toBe(true)
    })

    it('apuração do lote resulta em posição credora (só entradas com IBS/CBS)', () => {
      const companyRoot = detectCompanyCnpj(rawDocs)!
      const classified = classifyDirections(rawDocs, companyRoot)
      const result = calculateApuracao(classified)
      expect(result.position).toBe('CREDORA')
      expect(result.debito).toBe(0)
      expect(result.credito).toBeGreaterThan(0)
    })
  })
})
