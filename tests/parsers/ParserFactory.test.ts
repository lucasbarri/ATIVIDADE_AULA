import { describe, it, expect } from 'vitest'
import { ParserFactory } from '@/infrastructure/parsers/ParserFactory'
import { ParserNFe } from '@/infrastructure/parsers/ParserNFe'
import { ParserNFCe } from '@/infrastructure/parsers/ParserNFCe'
import { loadFixture } from '../helpers/loadFixture'

describe('ParserFactory', () => {
  const factory = new ParserFactory()

  it('getParser retorna a instância correta por tipo', () => {
    expect(factory.getParser('NFE')).toBeInstanceOf(ParserNFe)
    expect(factory.getParser('NFCE')).toBeInstanceOf(ParserNFCe)
  })

  it('getParserForXml detecta e retorna o parser certo em uma chamada', () => {
    const xml = loadFixture('nfe/nfe_rpa_com_ibs.xml')
    const parser = factory.getParserForXml(xml)
    expect(parser).toBeInstanceOf(ParserNFe)

    const doc = parser.parse(xml, 'x.xml')
    expect(doc.document_type).toBe('NFE')
  })

  it('processa um lote misto de tipos de documento corretamente', () => {
    const files = [
      'nfe/nfe_rpa_com_ibs.xml',
      'nfce/nfce_consumidor_anonimo.xml',
      'cte/cte_rpa_com_ibscbs.xml',
      'nfse/nfse_abrasf_simples_sem_ibscbs.xml',
    ]

    const types = files.map((f) => {
      const xml = loadFixture(f)
      return factory.getParserForXml(xml).parse(xml, f).document_type
    })

    expect(types).toEqual(['NFE', 'NFCE', 'CTE', 'NFSE'])
  })
})
