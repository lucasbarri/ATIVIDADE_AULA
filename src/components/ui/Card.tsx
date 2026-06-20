import type { ReactNode, CSSProperties } from 'react'

interface CardProps {
  children: ReactNode
  style?: CSSProperties
  padded?: boolean
}

export function Card({ children, style, padded = true }: CardProps) {
  return (
    <div
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-lg)',
        boxShadow: 'var(--shadow-card)',
        padding: padded ? '20px 24px' : 0,
        ...style,
      }}
    >
      {children}
    </div>
  )
}
