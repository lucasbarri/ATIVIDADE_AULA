import { describe, it, expect } from 'vitest'
import { ParserNFe } from '@/infrastructure/parsers/ParserNFe'
import { FiscalParsingError } from '@/domain/models/FiscalDocument'
import { loadFixture } from '../helpers/loadFixture'

describe('ParserNFe', () => {
  const parser = new ParserNFe()

  describe('canParse', () => {
    it('reconhece um XML de NF-e (mod 55)', () => {
      const xml = loadFixture('nfe/nfe_rpa_com_ibs.xml')
      expect(parser.canParse(xml)).toBe(true)
    })

    it('rejeita um XML de NFC-e (mod 65)', () => {
      const xml = loadFixture('nfce/nfce_consumidor_anonimo.xml')
      expect(parser.canParse(xml)).toBe(false)
    })

    it('rejeita um XML totalmente diferente', () => {
      expect(parser.canParse('<root><foo>bar</foo></root>')).toBe(false)
    })
  })

  describe('parse — RPA com IBS/CBS destacado (multi-item)', () => {
    const xml = loadFixture('nfe/nfe_rpa_com_ibs.xml')
    const doc = parser.parse(xml, 'nfe_rpa_com_ibs.xml')

    it('extrai a chave de acesso do protocolo (chNFe)', () => {
      expect(doc.access_key).toBe('35260511222333000181550010000012341123456789')
      expect(doc.access_key).toHaveLength(44)
    })

    it('classifica o tipo de documento corretamente', () => {
      expect(doc.document_type).toBe('NFE')
    })

    it('mapeia CRT=3 para regime RPA', () => {
      expect(doc.tax_regime).toBe('RPA')
    })

    it('extrai emitente e destinatário', () => {
      expect(doc.issuer.cnpj_cpf).toBe('11222333000181')
      expect(doc.issuer.name).toBe('FORNECEDOR EXEMPLO INDUSTRIA LTDA')
      expect(doc.receiver.cnpj_cpf).toBe('44555666000122')
    })

    it('extrai os 2 itens com seus respectivos CFOPs', () => {
      expect(doc.items).toHaveLength(2)
      expect(doc.items[0].cfop).toBe('6101')
      expect(doc.items[0].gross_value).toBe(10000)
    })

    it('extrai vIBS/vCBS por item a partir de gIBSCBS', () => {
      expect(doc.items[0].rtc.vIBS).toBe(10)
      expect(doc.items[0].rtc.vCBS).toBe(90)
      expect(doc.items[1].rtc.vIBS).toBe(10)
      expect(doc.items[1].rtc.vCBS).toBe(90)
    })

    it('prefere o total declarado em IBSCBSTot para os totais do documento', () => {
      expect(doc.totals.vIBS).toBe(20)
      expect(doc.totals.vCBS).toBe(180)
    })

    it('usa vNFTot como total_value quando presente (inclui IBS/CBS por fora)', () => {
      expect(doc.total_value).toBe(20200)
    })

    it('mapeia cStat=100 para status VALID', () => {
      expect(doc.status).toBe('VALID')
    })

    it('mapeia finNFe=1 para purpose NORMAL', () => {
      expect(doc.purpose).toBe('NORMAL')
    })

    it('preserva o XML bruto em raw_xml', () => {
      expect(doc.raw_xml).toBe(xml)
    })
  })

  describe('parse — Simples Nacional sem IBS/CBS', () => {
    const xml = loadFixture('nfe/nfe_simples_sem_ibs.xml')
    const doc = parser.parse(xml, 'nfe_simples_sem_ibs.xml')

    it('mapeia CRT=1 para regime SIMPLES_NACIONAL', () => {
      expect(doc.tax_regime).toBe('SIMPLES_NACIONAL')
    })

    it('retorna totals.vIBS/vCBS como undefined (não 0) quando o grupo IBSCBS está ausente', () => {
      expect(doc.totals.vIBS).toBeUndefined()
      expect(doc.totals.vCBS).toBeUndefined()
    })

    it('marca o item com rtc_impact NONE', () => {
      expect(doc.items[0].rtc_impact).toBe('NONE')
    })

    it('cai para ICMSTot.vNF quando vNFTot está ausente', () => {
      expect(doc.total_value).toBe(33.5)
    })
  })

  describe('parse — operação interestadual com IBS/CBS', () => {
    const xml = loadFixture('nfe/nfe_interestadual_ibs.xml')
    const doc = parser.parse(xml, 'nfe_interestadual_ibs.xml')

    it('extrai corretamente os valores de IBS/CBS', () => {
      expect(doc.totals.vIBS).toBe(10)
      expect(doc.totals.vCBS).toBe(90)
    })
  })

  describe('parse — exportação com IBS/CBS declarado como zero (operação imune)', () => {
    const xml = loadFixture('nfe/nfe_exportacao_multi_item.xml')
    const doc = parser.parse(xml, 'nfe_exportacao_multi_item.xml')

    it('distingue "declarado como zero" de "não declarado"', () => {
      // O grupo IBSCBS está presente com vIBS=0.00/vCBS=0.00 (não ausente).
      expect(doc.totals.vIBS).toBe(0)
      expect(doc.totals.vCBS).toBe(0)
    })

    it('soma corretamente os 2 itens em CFOP de exportação', () => {
      expect(doc.items).toHaveLength(2)
      expect(doc.items.every((i) => i.cfop === '7101')).toBe(true)
    })
  })

  describe('direção do documento (direction)', () => {
    it('usa tpNF como palpite quando companyCnpj não é informado (tpNF=1 → OUTBOUND)', () => {
      const xml = loadFixture('nfe/nfe_rpa_com_ibs.xml')
      const doc = parser.parse(xml, 'x.xml')
      expect(doc.direction).toBe('OUTBOUND')
    })

    it('classifica como INBOUND quando companyCnpj bate com o destinatário', () => {
      const xml = loadFixture('nfe/nfe_rpa_com_ibs.xml')
      const doc = parser.parse(xml, 'x.xml', { companyCnpj: '44555666000122' })
      expect(doc.direction).toBe('INBOUND')
      expect(doc.items[0].rtc_impact).toBe('CREDIT')
    })

    it('classifica como OUTBOUND quando companyCnpj bate com o emitente', () => {
      const xml = loadFixture('nfe/nfe_rpa_com_ibs.xml')
      const doc = parser.parse(xml, 'x.xml', { companyCnpj: '11222333000181' })
      expect(doc.direction).toBe('OUTBOUND')
      expect(doc.items[0].rtc_impact).toBe('DEBIT')
    })
  })

  describe('tratamento de erros', () => {
    it('lança FiscalParsingError para XML sem infNFe', () => {
      expect(() => parser.parse('<root></root>', 'invalido.xml')).toThrow(FiscalParsingError)
    })

    it('inclui o nome do arquivo de origem no erro', () => {
      try {
        parser.parse('<root></root>', 'invalido.xml')
        expect.unreachable('deveria ter lançado um erro')
      } catch (err) {
        expect(err).toBeInstanceOf(FiscalParsingError)
        expect((err as InstanceType<typeof FiscalParsingError>).source_filename).toBe('invalido.xml')
      }
    })
  })
})
