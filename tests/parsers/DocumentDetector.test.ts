import { describe, it, expect } from 'vitest'
import { DocumentDetector } from '@/infrastructure/parsers/DocumentDetector'
import { loadFixture } from '../helpers/loadFixture'

describe('DocumentDetector', () => {
  const detector = new DocumentDetector()

  it('detecta NF-e (mod 55) com alta confiança', () => {
    const result = detector.detect(loadFixture('nfe/nfe_rpa_com_ibs.xml'))
    expect(result).toEqual({ document_type: 'NFE', confidence: 'HIGH' })
  })

  it('detecta NFC-e (mod 65) com alta confiança', () => {
    const result = detector.detect(loadFixture('nfce/nfce_consumidor_anonimo.xml'))
    expect(result).toEqual({ document_type: 'NFCE', confidence: 'HIGH' })
  })

  it('detecta CT-e pela presença de infCte', () => {
    const result = detector.detect(loadFixture('cte/cte_rpa_com_ibscbs.xml'))
    expect(result.document_type).toBe('CTE')
  })

  it('detecta NFS-e pela presença de infNFSe', () => {
    const result = detector.detect(loadFixture('nfse/nfse_abrasf_simples_sem_ibscbs.xml'))
    expect(result.document_type).toBe('NFSE')
  })

  it('lança erro para XML não reconhecido', () => {
    expect(() => detector.detect('<root><foo>bar</foo></root>')).toThrow(
      /não reconhecido/
    )
  })

  it('detectType retorna apenas o tipo (atalho usado pelo ParserFactory)', () => {
    expect(detector.detectType(loadFixture('nfe/nfe_rpa_com_ibs.xml'))).toBe('NFE')
  })
})
