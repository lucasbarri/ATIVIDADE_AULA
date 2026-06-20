import type { DetectionResult, DocumentType } from '@/domain/models/FiscalDocument'

/**
 * Detecta o tipo de documento fiscal a partir do XML bruto, sem fazer o
 * parsing completo — checagem rápida por tags/namespace (RF-01.3).
 *
 * Ordem de checagem importa: infNFe aparece tanto em NF-e quanto em
 * NFC-e (mesmo schema), então o valor de <mod> é o desempate
 * (55 = NF-e, 65 = NFC-e). infCte e infNFSe são exclusivos dos seus tipos.
 */
export class DocumentDetector {
  detect(xml: string): DetectionResult {
    if (/<infNFe[\s>]/.test(xml)) {
      const modMatch = xml.match(/<mod>\s*(\d+)\s*<\/mod>/)
      const mod = modMatch?.[1]
      if (mod === '65') return { document_type: 'NFCE', confidence: 'HIGH' }
      if (mod === '55') return { document_type: 'NFE', confidence: 'HIGH' }
      // infNFe presente mas <mod> ausente/inesperado: assume-se NF-e (mais
      // comum), com confiança reduzida — o log de processamento deve
      // sinalizar isso ao usuário (RF-01.7).
      return { document_type: 'NFE', confidence: 'LOW' }
    }

    if (/<infCte[\s>]/.test(xml)) {
      return { document_type: 'CTE', confidence: 'HIGH' }
    }

    // NFS-e tem dois padrões reais em uso: ABRASF 2.01 (<InfNfse>, o mais
    // comum hoje) e o padrão nacional novo (<infNFSe>, ainda em adoção
    // gradual pelos municípios). Caixa diferente, mesmo nome — comparação
    // case-insensitive cobre os dois com uma regra só.
    if (/<infnfse[\s>]/i.test(xml)) {
      return { document_type: 'NFSE', confidence: 'HIGH' }
    }

    throw new Error(
      'Tipo de documento fiscal não reconhecido — esperado NF-e, NFC-e, CT-e ou NFS-e'
    )
  }

  /** Atalho usado pelo ParserFactory; lança o mesmo erro de detect(). */
  detectType(xml: string): DocumentType {
    return this.detect(xml).document_type
  }
}
