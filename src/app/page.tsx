'use client'

import { useFiscalStore } from '@/application/store/useFiscalStore'
import { UploadZone } from '@/components/upload/UploadZone'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { formatBRL } from '@/lib/utils'

export default function UploadPage() {
  const { documents, processingLog, isProcessing, companyCnpjRoot, processFiles, reset } = useFiscalStore()

  const errorCount = processingLog.filter((l) => l.status === 'ERROR').length
  const okCount = processingLog.filter((l) => l.status === 'OK').length

  return (
    <div style={{ maxWidth: 880, display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 4px' }}>Upload de documentos fiscais</h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: 14, margin: 0 }}>
          Os XMLs são processados inteiramente no seu navegador — nada é enviado a servidores nesta etapa.
        </p>
      </div>

      <UploadZone onFiles={(files) => processFiles(files)} isProcessing={isProcessing} />

      {documents.length > 0 && (
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)' }}>CNPJ raiz detectado</p>
              <p className="mono" style={{ margin: '2px 0 0', fontSize: 16, fontWeight: 600 }}>
                {companyCnpjRoot ?? '— não detectado —'}
              </p>
            </div>
            <button
              onClick={reset}
              style={{
                background: 'transparent',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--color-text-muted)',
                fontSize: 13,
                padding: '6px 12px',
                cursor: 'pointer',
              }}
            >
              Limpar sessão
            </button>
          </div>
        </Card>
      )}

      {processingLog.length === 0 ? (
        <EmptyState
          title="Nenhum arquivo processado ainda"
          description="Arraste XMLs de NF-e, NFC-e, CT-e ou NFS-e (ou um .zip com vários) na área acima para começar a apuração."
        />
      ) : (
        <Card padded={false}>
          <div
            style={{
              padding: '14px 20px',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex',
              gap: 16,
              fontSize: 13,
            }}
          >
            <span style={{ color: 'var(--color-credit)' }}>{okCount} processado{okCount === 1 ? '' : 's'}</span>
            {errorCount > 0 && (
              <span style={{ color: 'var(--color-danger)' }}>
                {errorCount} com erro
              </span>
            )}
          </div>
          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {processingLog
              .slice()
              .reverse()
              .map((entry, i) => (
                <div
                  key={`${entry.filename}-${i}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 20px',
                    borderBottom: '1px solid var(--color-border-subtle)',
                    fontSize: 13,
                  }}
                >
                  <span className="mono" style={{ color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {entry.filename}
                  </span>
                  {entry.status === 'OK' ? (
                    <Badge tone="accent">{entry.document_type}</Badge>
                  ) : (
                    <Badge tone="danger">{entry.message ?? 'Erro'}</Badge>
                  )}
                </div>
              ))}
          </div>
        </Card>
      )}

      {documents.length > 0 && (
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>
          Valor total processado:{' '}
          <span className="mono" style={{ color: 'var(--color-text)' }}>
            {formatBRL(documents.reduce((acc, d) => acc + d.total_value, 0))}
          </span>
          {' · '}
          Veja a apuração completa na aba <strong>Apuração</strong>.
        </p>
      )}
    </div>
  )
}
