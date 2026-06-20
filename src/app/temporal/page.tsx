'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useFiscalStore } from '@/application/store/useFiscalStore'
import { groupByPeriod, type PeriodGranularity } from '@/application/services/TaxAnalyzerService'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { formatBRL } from '@/lib/utils'

function toMoney(value: unknown): string {
  return formatBRL(typeof value === 'number' ? value : Number(value ?? 0))
}

export default function TemporalPage() {
  const documents = useFiscalStore((s) => s.documents)
  const [granularity, setGranularity] = useState<PeriodGranularity>('MONTH')

  const periods = useMemo(() => groupByPeriod(documents, granularity), [documents, granularity])

  if (documents.length === 0) {
    return (
      <EmptyState
        title="Nenhum documento carregado"
        description="Suba XMLs na aba Upload para ver a evolução temporal da apuração."
        action={
          <Link href="/">
            <Button>Ir para Upload</Button>
          </Link>
        }
      />
    )
  }

  if (periods.length === 0) {
    return (
      <EmptyState
        title="Nenhum documento válido no período"
        description="Todos os documentos carregados estão cancelados ou denegados — não há base para a análise temporal."
      />
    )
  }

  const best = periods.reduce((a, b) => (b.saldo > a.saldo ? b : a))
  const worst = periods.reduce((a, b) => (b.saldo < a.saldo ? b : a))
  const first = periods[0]!
  const last = periods[periods.length - 1]!
  const trend = periods.length < 2 ? 'estável' : last.saldo > first.saldo ? 'crescente' : last.saldo < first.saldo ? 'decrescente' : 'estável'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 4px' }}>Análise temporal</h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: 14, margin: 0 }}>
            Evolução do crédito, débito e saldo de IBS/CBS ao longo do tempo
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant={granularity === 'MONTH' ? 'primary' : 'secondary'} onClick={() => setGranularity('MONTH')}>
            Mensal
          </Button>
          <Button variant={granularity === 'QUARTER' ? 'primary' : 'secondary'} onClick={() => setGranularity('QUARTER')}>
            Trimestral
          </Button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <Card>
          <p style={{ margin: '0 0 6px', fontSize: 13, color: 'var(--color-text-muted)' }}>Melhor período</p>
          <p className="mono" style={{ margin: 0, fontSize: 18, fontWeight: 600, color: 'var(--color-credit)' }}>
            {best.label}
          </p>
          <p className="mono" style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--color-text-muted)' }}>
            {formatBRL(best.saldo)}
          </p>
        </Card>
        <Card>
          <p style={{ margin: '0 0 6px', fontSize: 13, color: 'var(--color-text-muted)' }}>Pior período</p>
          <p className="mono" style={{ margin: 0, fontSize: 18, fontWeight: 600, color: 'var(--color-debit)' }}>
            {worst.label}
          </p>
          <p className="mono" style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--color-text-muted)' }}>
            {formatBRL(worst.saldo)}
          </p>
        </Card>
        <Card>
          <p style={{ margin: '0 0 6px', fontSize: 13, color: 'var(--color-text-muted)' }}>Tendência do saldo</p>
          <p className="mono" style={{ margin: 0, fontSize: 18, fontWeight: 600, textTransform: 'capitalize' }}>
            {trend}
          </p>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--color-text-muted)' }}>
            {first.label} → {last.label}
          </p>
        </Card>
      </div>

      <Card>
        <p style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 600 }}>Crédito, débito e saldo por período</p>
        <div style={{ width: '100%', height: 280 }}>
          <ResponsiveContainer>
            <ComposedChart data={periods}>
              <CartesianGrid stroke="var(--color-border-subtle)" vertical={false} />
              <XAxis dataKey="label" stroke="var(--color-text-faint)" fontSize={12} fontFamily="var(--font-mono)" />
              <YAxis stroke="var(--color-text-faint)" fontSize={12} fontFamily="var(--font-mono)" />
              <Tooltip
                contentStyle={{
                  background: 'var(--color-surface-raised)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 8,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12,
                }}
                formatter={(value) => toMoney(value)}
              />
              <Bar dataKey="credito" fill="var(--color-credit)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="debito" fill="var(--color-debit)" radius={[4, 4, 0, 0]} />
              <Line type="monotone" dataKey="saldo" stroke="var(--color-accent)" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <p style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 600 }}>Saldo acumulado</p>
        <div style={{ width: '100%', height: 220 }}>
          <ResponsiveContainer>
            <AreaChart data={periods}>
              <defs>
                <linearGradient id="saldoAcumuladoFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--color-border-subtle)" vertical={false} />
              <XAxis dataKey="label" stroke="var(--color-text-faint)" fontSize={12} fontFamily="var(--font-mono)" />
              <YAxis stroke="var(--color-text-faint)" fontSize={12} fontFamily="var(--font-mono)" />
              <Tooltip
                contentStyle={{
                  background: 'var(--color-surface-raised)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 8,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12,
                }}
                formatter={(value) => toMoney(value)}
              />
              <Area type="monotone" dataKey="saldoAcumulado" stroke="var(--color-accent)" fill="url(#saldoAcumuladoFill)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card padded={false}>
        <table className="mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--color-text-muted)' }}>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Período</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Crédito</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Débito</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Saldo</th>
              <th style={{ padding: '10px 20px', fontWeight: 500 }}>Saldo acumulado</th>
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.periodKey} style={{ borderTop: '1px solid var(--color-border-subtle)' }}>
                <td style={{ padding: '10px 20px' }}>{p.label}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-credit)' }}>{formatBRL(p.credito)}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-debit)' }}>{formatBRL(p.debito)}</td>
                <td style={{ padding: '10px 20px' }}>{formatBRL(p.saldo)}</td>
                <td style={{ padding: '10px 20px', color: 'var(--color-text-muted)' }}>{formatBRL(p.saldoAcumulado)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
