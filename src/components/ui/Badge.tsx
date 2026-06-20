import type { ReactNode } from 'react'

type BadgeTone = 'credit' | 'debit' | 'accent' | 'danger' | 'neutral'

interface BadgeProps {
  children: ReactNode
  tone?: BadgeTone
}

const TONE_STYLES: Record<BadgeTone, { color: string; bg: string }> = {
  credit: { color: 'var(--color-credit)', bg: 'var(--color-credit-bg)' },
  debit: { color: 'var(--color-debit)', bg: 'var(--color-debit-bg)' },
  accent: { color: 'var(--color-accent)', bg: 'var(--color-accent-bg)' },
  danger: { color: 'var(--color-danger)', bg: 'var(--color-danger-bg)' },
  neutral: { color: 'var(--color-text-muted)', bg: 'var(--color-border-subtle)' },
}

export function Badge({ children, tone = 'neutral' }: BadgeProps) {
  const { color, bg } = TONE_STYLES[tone]
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '3px 10px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        fontFamily: 'var(--font-mono)',
        letterSpacing: '0.02em',
        color,
        background: bg,
      }}
    >
      {children}
    </span>
  )
}
