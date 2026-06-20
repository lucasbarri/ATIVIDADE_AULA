import { describe, it, expect } from 'vitest'
import { ParserNFCe } from '@/infrastructure/parsers/ParserNFCe'
import { loadFixture } from '../helpers/loadFixture'

describe('ParserNFCe', () => {
  const parser = new ParserNFCe()

  describe('canParse', () => {
    it('reconhece um XML de NFC-e (mod 65)', () => {
      expect(parser.canParse(loadFixture('nfce/nfce_consumidor_anonimo.xml'))).toBe(true)
    })

    it('rejeita um XML de NF-e (mod 55)', () => {
      expect(parser.canParse(loadFixture('nfe/nfe_rpa_com_ibs.xml'))).toBe(false)
    })
  })

  describe('parse — consumidor anônimo (sem <dest>)', () => {
    const doc = parser.parse(loadFixture('nfce/nfce_consumidor_anonimo.xml'), 'x.xml')

    it('classifica o tipo de documento como NFCE', () => {
      expect(doc.document_type).toBe('NFCE')
    })

    it('preenche receiver com nome padrão quando não identificado', () => {
      expect(doc.receiver.cnpj_cpf).toBe('')
      expect(doc.receiver.name).toBe('CONSUMIDOR NÃO IDENTIFICADO')
    })

    it('extrai IBS/CBS do item corretamente', () => {
      expect(doc.items[0].rtc.vIBS).toBe(0.03)
      expect(doc.items[0].rtc.vCBS).toBe(0.23)
    })
  })

  describe('parse — consumidor identificado por CPF', () => {
    const doc = parser.parse(loadFixture('nfce/nfce_consumidor_identificado.xml'), 'x.xml')

    it('extrai o CPF do consumidor como receiver.cnpj_cpf', () => {
      expect(doc.receiver.cnpj_cpf).toBe('11122233344')
      expect(doc.receiver.name).toBe('CONSUMIDOR EXEMPLO IDENTIFICADO')
    })
  })

  describe('parse — múltiplos itens', () => {
    const doc = parser.parse(loadFixture('nfce/nfce_multi_item.xml'), 'x.xml')

    it('extrai todos os itens do cupom', () => {
      expect(doc.items).toHaveLength(2)
    })

    it('soma os totais do documento a partir de IBSCBSTot', () => {
      expect(doc.totals.vIBS).toBe(0.06)
      expect(doc.totals.vCBS).toBe(0.5)
    })

    it('calcula total_value a partir de vNFTot', () => {
      expect(doc.total_value).toBe(55.56)
    })
  })
})
