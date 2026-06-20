import type { DocumentType } from '@/domain/models/FiscalDocument'
import type { IXmlParser } from './IXmlParser'
import { DocumentDetector } from './DocumentDetector'
import { ParserNFe } from './ParserNFe'
import { ParserNFCe } from './ParserNFCe'
import { ParserCTe } from './ParserCTe'
import { ParserNFSe } from './ParserNFSe'

/**
 * Factory de parsers (RF-01.3). Para adicionar um novo tipo de documento,
 * ver CONTRIBUTING.md → "Como adicionar um novo parser": implementar
 * IXmlParser, registrar aqui e no DocumentDetector.
 */
export class ParserFactory {
  private readonly detector = new DocumentDetector()
  private readonly parsers: Record<DocumentType, IXmlParser> = {
    NFE: new ParserNFe(),
    NFCE: new ParserNFCe(),
    CTE: new ParserCTe(),
    NFSE: new ParserNFSe(),
  }

  /** Retorna o parser correto para o tipo já detectado. */
  getParser(documentType: DocumentType): IXmlParser {
    return this.parsers[documentType]
  }

  /** Detecta o tipo e retorna o parser correspondente em uma única chamada. */
  getParserForXml(xml: string): IXmlParser {
    const documentType = this.detector.detectType(xml)
    return this.getParser(documentType)
  }
}
