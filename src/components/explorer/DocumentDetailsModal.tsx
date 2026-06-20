'use client'

import type { FiscalDocument } from '@/domain/models/FiscalDocument'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { formatBRL } from '@/lib/utils'

interface DocumentDetailsModalProps {
  document: FiscalDocument
  onClose: () => void
}

function Field({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p style={{ margin: '0 0 2px', fontSize: 12, color: 'var(--color-text-muted)' }}>{label}</p>
      <p className={mono ? 'mono' : undefined} style={{ margin: 0, fontSize: 14 }}>
        {value || '—'}
      </p>
    </div>
  )
}

export function DocumentDetailsModal({ document, onClose }: DocumentDetailsModalProps) {
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(8, 10, 16, 0.65)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '48px 24px',
        overflowY: 'auto',
        zIndex: 50,
      }}
    >
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 640 }}>
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
            <div>
              <Badge tone="accent">{document.document_type}</Badge>
              <p className="mono" style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--color-text-muted)' }}>
                {document.access_key}
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Fechar"
              style={{
                background: 'transparent',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--color-text-muted)',
                width: 28,
                height: 28,
                cursor: 'pointer',
              }}
            >
              ×
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
            <Field label="Emitente" value={`${document.issuer.name} (${document.issuer.cnpj_cpf || '—'})`} mono={false} />
            <Field label="Destinatário" value={`${document.receiver.name} (${document.receiver.cnpj_cpf || '—'})`} mono={false} />
            <Field label="Emissão" value={document.issue_date} />
            <Field label="Regime do emitente" value={document.tax_regime} />
            <Field label="Direção" value={document.direction} />
            <Field label="Status" value={document.status} />
            <Field label="Finalidade" value={document.purpose} />
            <Field label="Valor total" value={formatBRL(document.total_value)} />
            <Field label="IBS (total)" value={document.totals.vIBS !== undefined ? formatBRL(document.totals.vIBS) : 'não declarado'} />
            <Field label="CBS (total)" value={document.totals.vCBS !== undefined ? formatBRL(document.totals.vCBS) : 'não declarado'} />
          </div>

          <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 600 }}>Itens ({document.items.length})</p>
          <div style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
            <table className="mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--color-text-muted)' }}>
                  <th style={{ padding: '8px 12px', fontWeight: 500 }}>Descrição</th>
                  <th style={{ padding: '8px 12px', fontWeight: 500 }}>CFOP</th>
                  <th style={{ padding: '8px 12px', fontWeight: 500 }}>Valor</th>
                  <th style={{ padding: '8px 12px', fontWeight: 500 }}>IBS</th>
                  <th style={{ padding: '8px 12px', fontWeight: 500 }}>CBS</th>
                </tr>
              </thead>
              <tbody>
                {document.items.map((item) => (
                  <tr key={item.item_number} style={{ borderTop: '1px solid var(--color-border-subtle)' }}>
                    <td style={{ padding: '8px 12px', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.description}
                    </td>
                    <td style={{ padding: '8px 12px' }}>{item.cfop || '—'}</td>
                    <td style={{ padding: '8px 12px' }}>{formatBRL(item.gross_value)}</td>
                    <td style={{ padding: '8px 12px', color: 'var(--color-credit)' }}>
                      {item.rtc.vIBS !== undefined ? formatBRL(item.rtc.vIBS) : '—'}
                    </td>
                    <td style={{ padding: '8px 12px', color: 'var(--color-debit)' }}>
                      {item.rtc.vCBS !== undefined ? formatBRL(item.rtc.vCBS) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  )
}
