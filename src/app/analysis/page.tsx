'use client'

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useFiscalStore } from '@/application/store/useFiscalStore'
import { calculateApuracao, groupByCfop, groupByDocumentType } from '@/application/services/TaxAnalyzerService'
import { exportToExcel, exportToCSV } from '@/application/services/ExportService'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StampBadge } from '@/components/ui/StampBadge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Button } from '@/components/ui/Button'
import { formatBRL, formatPercent } from '@/lib/utils'
import Link from 'next/link'

function KpiCard({ label, value, tone }: { label: string; value: string; tone?: 'credit' | 'debit' }) {
  const color = tone === 'credit' ? 'var(--color-credit)' : tone === 'debit' ? 'var(--color-debit)' : 'var(--color-text)'
  return (
    <Card>
      <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--color-text-muted)' }}>{label}</p>
      <p className="mono" style={{ margin: 0, fontSize: 28, fontWeight: 600, color }}>
        {value}
      </p>
    </Card>
  )
}

export default function AnalysisPage() {
  const documents = useFiscalStore((s) => s.documents)

  if (documents.length === 0) {
    return (
      <EmptyState
        title="Ainda não há documentos para apurar"
        description="A apuração é calculada a partir dos XMLs carregados na sessão. Vá até a aba Upload e solte os arquivos lá primeiro."
        action={
          <Link href="/">
            <Button>Ir para Upload</Button>
          </Link>
        }
      />
    )
  }

  const apuracao = calculateApuracao(documents)
  const cfopGroups = groupByCfop(documents).slice(0, 12)
  const typeSummary = groupByDocumentType(documents)

  const DOC_TYPE_LABEL: Record<string, string> = {
    NFE: 'NF-e',
    NFCE: 'NFC-e',
    CTE: 'CT-e',
    NFSE: 'NFS-e',
  }

  const stampTone = apuracao.position === 'CREDORA' ? 'credit' : apuracao.position === 'DEVEDORA' ? 'debit' : 'neutral'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 4px' }}>Apuração RTC</h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: 14, margin: 0 }}>
            {apuracao.documentCount} documento{apuracao.documentCount === 1 ? '' : 's'} válido
            {apuracao.documentCount === 1 ? '' : 's'} considerado{apuracao.documentCount === 1 ? '' : 's'} no período carregado
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="secondary" onClick={() => exportToCSV(documents)}>
            Exportar CSV
          </Button>
          <Button variant="secondary" onClick={() => exportToExcel(documents)}>
            Exportar Excel
          </Button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
        <KpiCard label="Crédito IBS/CBS (entradas)" value={formatBRL(apuracao.credito)} tone="credit" />
        <KpiCard label="Débito IBS/CBS (saídas)" value={formatBRL(apuracao.debito)} tone="debit" />
        <KpiCard
          label="Saldo do período"
          value={formatBRL(apuracao.saldo)}
          tone={apuracao.saldo >= 0 ? 'credit' : 'debit'}
        />
        <Card>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--color-text-muted)' }}>Posição</p>
          <StampBadge label={apuracao.position} tone={stampTone} />
        </Card>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
        <Card>
          <p style={{ margin: '0 0 6px', fontSize: 13, color: 'var(--color-text-muted)' }}>Índice de crédito</p>
          <p className="mono" style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{formatPercent(apuracao.creditRate)}</p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--color-text-faint)' }}>crédito ÷ entradas</p>
        </Card>
        <Card>
          <p style={{ margin: '0 0 6px', fontSize: 13, color: 'var(--color-text-muted)' }}>Índice de débito</p>
          <p className="mono" style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{formatPercent(apuracao.debitRate)}</p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--color-text-faint)' }}>débito ÷ saídas</p>
        </Card>
        <Card>
          <p style={{ margin: '0 0 6px', fontSize: 13, color: 'var(--color-text-muted)' }}>Índice de saldo</p>
          <p className="mono" style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{formatPercent(apuracao.balanceRate)}</p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--color-text-faint)' }}>saldo ÷ saídas</p>
        </Card>
      </div>

      <Card padded={false}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--color-border)', fontSize: 14, fontWeight: 600 }}>
          Resumo por tipo de documento
        </div>
        <table className="mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--color-text-muted)' }}>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Tipo</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Entradas</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Valor entradas</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Saídas</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Valor saídas</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Crédito</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Débito</th>
            </tr>
          </thead>
          <tbody>
            {typeSummary.map((t) => (
              <tr key={t.document_type} style={{ borderTop: '1px solid var(--color-border-subtle)' }}>
                <td style={{ padding: '10px 20px' }}>
                  <Badge tone="accent">{DOC_TYPE_LABEL[t.document_type] ?? t.document_type}</Badge>
                </td>
                <td style={{ padding: '10px 20px' }}>{t.countInbound}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-credit)' }}>{formatBRL(t.valueInbound)}</td>
                <td style={{ padding: '10px 20px' }}>{t.countOutbound}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-debit)' }}>{formatBRL(t.valueOutbound)}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-credit)' }}>{formatBRL(t.credito)}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-debit)' }}>{formatBRL(t.debito)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ margin: 0, padding: '12px 20px', fontSize: 12, color: 'var(--color-text-faint)', borderTop: '1px solid var(--color-border-subtle)' }}>
          DANFe não aparece como linha separada — é a representação impressa da NF-e, os dados já estão em "NF-e".
        </p>
      </Card>

      <Card>
        <p style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 600 }}>Crédito × débito por CFOP</p>
        <div style={{ width: '100%', height: 280 }}>
          <ResponsiveContainer>
            <BarChart data={cfopGroups}>
              <CartesianGrid stroke="var(--color-border-subtle)" vertical={false} />
              <XAxis dataKey="cfop" stroke="var(--color-text-faint)" fontSize={12} fontFamily="var(--font-mono)" />
              <YAxis stroke="var(--color-text-faint)" fontSize={12} fontFamily="var(--font-mono)" />
              <Tooltip
                contentStyle={{
                  background: 'var(--color-surface-raised)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 8,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12,
                }}
                formatter={(value) => formatBRL(typeof value === 'number' ? value : Number(value ?? 0))}
              />
              <Bar dataKey="credito" fill="var(--color-credit)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="debito" fill="var(--color-debit)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card padded={false}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--color-border)', fontSize: 14, fontWeight: 600 }}>
          Detalhamento por CFOP
        </div>
        <table className="mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--color-text-muted)' }}>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>CFOP</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Crédito</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Débito</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Itens</th>
            </tr>
          </thead>
          <tbody>
            {cfopGroups.map((g) => (
              <tr key={g.cfop} style={{ borderTop: '1px solid var(--color-border-subtle)' }}>
                <td style={{ padding: '10px 20px' }}>{g.cfop}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-credit)' }}>{formatBRL(g.credito)}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-debit)' }}>{formatBRL(g.debito)}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-text-muted)' }}>{g.itemCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
