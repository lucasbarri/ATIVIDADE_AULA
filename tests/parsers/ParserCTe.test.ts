import { describe, it, expect } from 'vitest'
import { ParserCTe } from '@/infrastructure/parsers/ParserCTe'
import { loadFixture } from '../helpers/loadFixture'

describe('ParserCTe', () => {
  const parser = new ParserCTe()

  it('reconhece um XML de CT-e pela presença de <infCte>', () => {
    expect(parser.canParse(loadFixture('cte/cte_simples_toma_destinatario.xml'))).toBe(true)
    expect(parser.canParse(loadFixture('nfe/nfe_rpa_com_ibs.xml'))).toBe(false)
  })

  describe('parse — Simples Nacional, sem IBS/CBS, tomador=destinatário (caso real validado)', () => {
    const doc = parser.parse(loadFixture('cte/cte_simples_toma_destinatario.xml'), 'x.xml')

    it('classifica o tipo de documento como CTE', () => {
      expect(doc.document_type).toBe('CTE')
    })

    it('mapeia CRT=1 para SIMPLES_NACIONAL', () => {
      expect(doc.tax_regime).toBe('SIMPLES_NACIONAL')
    })

    it('extrai o grupo de impostos do caminho correto (<imp>, não <imposto>)', () => {
      // Documento real do Simples Nacional não tem IBSCBS — deve ficar
      // undefined (ausente), não 0.
      expect(doc.totals.vIBS).toBeUndefined()
      expect(doc.totals.vCBS).toBeUndefined()
      expect(doc.items[0].rtc_impact).toBe('NONE')
    })

    it('trata a prestação de serviço como item único, valor de vPrest.vTPrest', () => {
      expect(doc.items).toHaveLength(1)
      expect(doc.items[0].gross_value).toBe(7409.21)
    })

    it('extrai a chave de acesso de protCTe.infProt.chCTe', () => {
      expect(doc.access_key).toHaveLength(44)
    })

    it('usa o destinatário como tomador quando toma3.toma=3', () => {
      expect(doc.receiver.cnpj_cpf).toBe('44555666000122')
    })

    it('total_value cai para vTPrest puro quando vTotDFe está ausente (normal sem IBSCBS)', () => {
      expect(doc.total_value).toBe(7409.21)
    })
  })

  describe('parse — RPA com IBS/CBS declarado', () => {
    const doc = parser.parse(loadFixture('cte/cte_rpa_com_ibscbs.xml'), 'x.xml')

    it('mapeia CRT=3 para RPA', () => {
      expect(doc.tax_regime).toBe('RPA')
    })

    it('extrai vIBS/vCBS do grupo imp.IBSCBS.gIBSCBS', () => {
      expect(doc.totals.vIBS).toBe(0.5)
      expect(doc.totals.vCBS).toBe(4.5)
    })

    it('usa o destinatário como tomador (toma3.toma=3)', () => {
      expect(doc.receiver.cnpj_cpf).toBe('44555666000122')
    })
  })

  describe('parse — tomador é o remetente (toma3.toma=0)', () => {
    const doc = parser.parse(loadFixture('cte/cte_toma_remetente.xml'), 'x.xml')

    it('usa o REMETENTE como receiver, não o destinatário da carga', () => {
      // Neste fixture, rem.CNPJ = 44555666000122 e dest.CNPJ = 99888777000155.
      // O tomador (quem paga o frete) é o remetente, não o destinatário.
      expect(doc.receiver.cnpj_cpf).toBe('44555666000122')
    })

    it('classifica a direção com base no tomador correto, não no destinatário físico', () => {
      const docComCompanyCnpj = parser.parse(loadFixture('cte/cte_toma_remetente.xml'), 'x.xml', {
        companyCnpj: '44555666000122',
      })
      expect(docComCompanyCnpj.direction).toBe('INBOUND')
    })
  })

  describe('tratamento de erros', () => {
    it('lança erro para XML sem infCte', () => {
      expect(() => parser.parse('<root></root>', 'invalido.xml')).toThrow()
    })
  })
})
