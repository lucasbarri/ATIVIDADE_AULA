import { create } from 'zustand'
import JSZip from 'jszip'
import type { FiscalDocument, DocumentType } from '@/domain/models/FiscalDocument'
import { FiscalParsingError } from '@/domain/models/FiscalDocument'
import { ParserFactory } from '@/infrastructure/parsers/ParserFactory'
import { detectCompanyCnpj, classifyDirections } from '@/application/services/TaxAnalyzerService'

export interface ProcessingLogEntry {
  filename: string
  status: 'OK' | 'ERROR'
  document_type?: DocumentType
  message?: string
}

interface FiscalState {
  documents: FiscalDocument[]
  companyCnpjRoot: string | undefined
  processingLog: ProcessingLogEntry[]
  isProcessing: boolean
  /**
   * Processa uma lista de arquivos (RF-01.1): .xml individuais e .zip
   * contendo múltiplos XMLs. Documentos novos são somados aos já
   * carregados na sessão, e o CNPJ raiz + direção de TODO o lote
   * (não só os novos arquivos) é recalculado — adicionar mais XMLs pode
   * mudar qual CNPJ é o mais frequente.
   */
  processFiles: (files: File[]) => Promise<void>
  reset: () => void
}

const factory = new ParserFactory()

async function extractXmlEntries(file: File): Promise<{ filename: string; xml: string }[]> {
  if (file.name.toLowerCase().endsWith('.zip')) {
    const zip = await JSZip.loadAsync(file)
    const entries = Object.values(zip.files).filter(
      (entry) => !entry.dir && entry.name.toLowerCase().endsWith('.xml')
    )
    return Promise.all(
      entries.map(async (entry) => ({
        filename: entry.name,
        xml: await entry.async('string'),
      }))
    )
  }

  if (file.name.toLowerCase().endsWith('.xml')) {
    return [{ filename: file.name, xml: await file.text() }]
  }

  // Arquivo de tipo não suportado — vira uma entrada de erro no log,
  // não interrompe o restante do lote (RF-01.7).
  return [{ filename: file.name, xml: '' }]
}

export const useFiscalStore = create<FiscalState>((set, get) => ({
  documents: [],
  companyCnpjRoot: undefined,
  processingLog: [],
  isProcessing: false,

  async processFiles(files: File[]) {
    set({ isProcessing: true })

    const newDocuments: FiscalDocument[] = []
    const newLog: ProcessingLogEntry[] = []

    for (const file of files) {
      let entries: { filename: string; xml: string }[]
      try {
        entries = await extractXmlEntries(file)
      } catch (err) {
        newLog.push({
          filename: file.name,
          status: 'ERROR',
          message: `Falha ao extrair ZIP: ${err instanceof Error ? err.message : String(err)}`,
        })
        continue
      }

      for (const { filename, xml } of entries) {
        if (!xml) {
          newLog.push({
            filename,
            status: 'ERROR',
            message: 'Tipo de arquivo não suportado (esperado .xml ou .zip)',
          })
          continue
        }

        try {
          const parser = factory.getParserForXml(xml)
          const doc = parser.parse(xml, filename)
          newDocuments.push(doc)
          newLog.push({ filename, status: 'OK', document_type: doc.document_type })
        } catch (err) {
          const message =
            err instanceof FiscalParsingError
              ? err.message
              : `Erro inesperado: ${err instanceof Error ? err.message : String(err)}`
          newLog.push({ filename, status: 'ERROR', message })
        }
      }
    }

    const combined = [...get().documents, ...newDocuments]
    const companyCnpjRoot = detectCompanyCnpj(combined)
    const classified = companyCnpjRoot ? classifyDirections(combined, companyCnpjRoot) : combined

    set((state) => ({
      documents: classified,
      companyCnpjRoot,
      processingLog: [...state.processingLog, ...newLog],
      isProcessing: false,
    }))
  },

  reset() {
    set({ documents: [], companyCnpjRoot: undefined, processingLog: [], isProcessing: false })
  },
}))
