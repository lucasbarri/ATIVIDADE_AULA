'use client'

import Link from 'next/link'
import { useFiscalStore } from '@/application/store/useFiscalStore'
import { getInconformes } from '@/application/services/TaxAnalyzerService'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { formatBRL } from '@/lib/utils'

export default function ReportsPage() {
  const documents = useFiscalStore((s) => s.documents)

  if (documents.length === 0) {
    return (
      <EmptyState
        title="Nenhum documento carregado"
        description="Suba XMLs na aba Upload para rodar a checagem de conformidade."
        action={
          <Link href="/">
            <Button>Ir para Upload</Button>
          </Link>
        }
      />
    )
  }

  const inconformes = getInconformes(documents)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 4px' }}>Conformidade</h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: 14, margin: 0 }}>
          Emitentes em Regime Normal (RPA) que não destacaram IBS/CBS a partir de 2026, conforme exigido pela LC 214/2025.
        </p>
      </div>

      {inconformes.length === 0 ? (
        <EmptyState
          title="Nenhuma inconformidade encontrada"
          description="Todos os documentos de emitentes em Regime Normal (RPA) emitidos em 2026 ou depois têm IBS/CBS destacado — ou ainda não há documentos nessa condição no lote."
        />
      ) : (
        <>
          <Card style={{ borderColor: 'var(--color-danger)' }}>
            <p style={{ margin: 0, fontSize: 14 }}>
              <strong style={{ color: 'var(--color-danger)' }}>{inconformes.length}</strong> documento
              {inconformes.length === 1 ? '' : 's'} sem IBS/CBS destacado encontrado{inconformes.length === 1 ? '' : 's'}.
            </p>
          </Card>

          <Card padded={false}>
            <table className="mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--color-text-muted)' }}>
                  <th style={{ padding: '12px 20px', fontWeight: 500 }}>Emitente</th>
                  <th style={{ padding: '12px 20px', fontWeight: 500 }}>Chave de acesso</th>
                  <th style={{ padding: '12px 20px', fontWeight: 500 }}>Emissão</th>
                  <th style={{ padding: '12px 20px', fontWeight: 500 }}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {inconformes.map(({ document }) => (
                  <tr key={document.access_key} style={{ borderTop: '1px solid var(--color-border-subtle)' }}>
                    <td
                      style={{
                        padding: '10px 20px',
                        maxWidth: 240,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {document.issuer.name}
                    </td>
                    <td style={{ padding: '10px 20px', fontSize: 11, color: 'var(--color-text-muted)' }}>
                      {document.access_key}
                    </td>
                    <td style={{ padding: '10px 20px' }}>{document.issue_date.slice(0, 10)}</td>
                    <td style={{ padding: '10px 20px' }}>
                      {formatBRL(document.total_value)} <Badge tone="danger">SEM IBS/CBS</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  )
}
