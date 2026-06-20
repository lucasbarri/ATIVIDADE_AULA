'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useFiscalStore } from '@/application/store/useFiscalStore'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { DocumentDetailsModal } from '@/components/explorer/DocumentDetailsModal'
import { formatBRL } from '@/lib/utils'
import type { FiscalDocument } from '@/domain/models/FiscalDocument'

export default function ExplorerPage() {
  const documents = useFiscalStore((s) => s.documents)
  const [selected, setSelected] = useState<FiscalDocument | null>(null)

  if (documents.length === 0) {
    return (
      <EmptyState
        title="Nenhum documento carregado"
        description="Suba XMLs na aba Upload para ver o detalhamento de cada documento aqui."
        action={
          <Link href="/">
            <Button>Ir para Upload</Button>
          </Link>
        }
      />
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 4px' }}>Explorador de documentos</h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: 14, margin: 0 }}>
          {documents.length} documento{documents.length === 1 ? '' : 's'} na sessão — clique em uma linha para ver os itens
        </p>
      </div>

      <Card padded={false}>
        <table className="mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--color-text-muted)' }}>
              <th style={{ padding: '12px 20px', fontWeight: 500 }}>Tipo</th>
              <th style={{ padding: '12px 20px', fontWeight: 500 }}>Emitente</th>
              <th style={{ padding: '12px 20px', fontWeight: 500 }}>Emissão</th>
              <th style={{ padding: '12px 20px', fontWeight: 500 }}>Direção</th>
              <th style={{ padding: '12px 20px', fontWeight: 500 }}>Valor</th>
              <th style={{ padding: '12px 20px', fontWeight: 500 }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {documents.map((doc) => (
              <tr
                key={doc.access_key}
                onClick={() => setSelected(doc)}
                style={{ borderTop: '1px solid var(--color-border-subtle)', cursor: 'pointer' }}
              >
                <td style={{ padding: '10px 20px' }}>
                  <Badge tone="accent">{doc.document_type}</Badge>
                </td>
                <td
                  style={{
                    padding: '10px 20px',
                    maxWidth: 220,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {doc.issuer.name || '—'}
                </td>
                <td style={{ padding: '10px 20px' }}>{doc.issue_date.slice(0, 10)}</td>
                <td style={{ padding: '10px 20px' }}>
                  <Badge tone={doc.direction === 'INBOUND' ? 'credit' : 'debit'}>
                    {doc.direction === 'INBOUND' ? 'ENTRADA' : 'SAÍDA'}
                  </Badge>
                </td>
                <td style={{ padding: '10px 20px' }}>{formatBRL(doc.total_value)}</td>
                <td style={{ padding: '10px 20px' }}>
                  <Badge tone={doc.status === 'VALID' ? 'neutral' : 'danger'}>{doc.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {selected && <DocumentDetailsModal document={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
