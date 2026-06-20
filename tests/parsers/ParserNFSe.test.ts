import { describe, it, expect } from 'vitest'
import { ParserNFSe } from '@/infrastructure/parsers/ParserNFSe'
import { loadFixture } from '../helpers/loadFixture'

describe('ParserNFSe', () => {
  const parser = new ParserNFSe()

  describe('canParse', () => {
    it('reconhece ABRASF (<InfNfse>, maiúscula diferente do padrão nacional)', () => {
      expect(parser.canParse(loadFixture('nfse/nfse_abrasf_simples_sem_ibscbs.xml'))).toBe(true)
    })

    it('reconhece o padrão nacional (<infNFSe>)', () => {
      expect(parser.canParse(loadFixture('nfse/nfse_nacional_com_ibscbs.xml'))).toBe(true)
    })

    it('rejeita um XML de NF-e', () => {
      expect(parser.canParse(loadFixture('nfe/nfe_rpa_com_ibs.xml'))).toBe(false)
    })
  })

  describe('parse — ABRASF, prestador Simples Nacional, sem IBS/CBS (caso real validado)', () => {
    const doc = parser.parse(loadFixture('nfse/nfse_abrasf_simples_sem_ibscbs.xml'), 'x.xml')

    it('classifica o tipo de documento como NFSE', () => {
      expect(doc.document_type).toBe('NFSE')
    })

    it('usa o atributo Id de InfNfse como chave (não é numérica/44 dígitos)', () => {
      expect(doc.access_key).toBe('ABC123EXEMPLO00000000000000001')
    })

    it('mapeia OptanteSimplesNacional=1 para SIMPLES_NACIONAL', () => {
      expect(doc.tax_regime).toBe('SIMPLES_NACIONAL')
    })

    it('extrai prestador e tomador corretamente', () => {
      expect(doc.issuer.cnpj_cpf).toBe('22333444000155')
      expect(doc.receiver.cnpj_cpf).toBe('44555666000122')
    })

    it('usa ValorServicos como valor bruto do item e total_value', () => {
      expect(doc.items[0].gross_value).toBe(132)
      expect(doc.total_value).toBe(132)
    })

    it('IBS/CBS ficam undefined quando o município ainda não declara (não é erro)', () => {
      expect(doc.totals.vIBS).toBeUndefined()
      expect(doc.totals.vCBS).toBeUndefined()
      expect(doc.items[0].rtc_impact).toBe('NONE')
    })

    it('usa ItemListaServico como "cfop" para fins de agrupamento/relatório', () => {
      expect(doc.items[0].cfop).toBe('110201')
    })

    it('é tratado como VALID (ABRASF não expõe status no CompNfse normal)', () => {
      expect(doc.status).toBe('VALID')
    })
  })

  describe('parse — ABRASF, prestador não optante pelo Simples (RPA), sem IBS/CBS', () => {
    const doc = parser.parse(loadFixture('nfse/nfse_abrasf_rpa_sem_ibscbs.xml'), 'x.xml')

    it('mapeia OptanteSimplesNacional=2 para RPA', () => {
      expect(doc.tax_regime).toBe('RPA')
    })

    it('extrai a descrição do serviço (Discriminacao)', () => {
      expect(doc.items[0].description).toBe('Consultoria empresarial exemplo')
    })
  })

  describe('parse — padrão nacional novo (fallback especulativo)', () => {
    const doc = parser.parse(loadFixture('nfse/nfse_nacional_com_ibscbs.xml'), 'x.xml')

    it('ainda processa o caminho infNFSe quando InfNfse (ABRASF) está ausente', () => {
      expect(doc.document_type).toBe('NFSE')
      expect(doc.totals.vIBS).toBe(3)
      expect(doc.totals.vCBS).toBe(27)
    })
  })

  describe('tratamento de erros', () => {
    it('lança erro para XML sem InfNfse/infNFSe', () => {
      expect(() => parser.parse('<root></root>', 'invalido.xml')).toThrow()
    })
  })
})
