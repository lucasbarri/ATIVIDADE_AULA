import type { ReactNode } from 'react'

interface EmptyStateProps {
  title: string
  description: string
  action?: ReactNode
}

/**
 * Per CONTRIBUTING.md (backlog Sprint 7): EmptyStates devem ter
 * orientações específicas, não só "nenhum dado encontrado". Cada uso
 * deve dizer o que fazer a seguir.
 */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div
      style={{
        textAlign: 'center',
        padding: '48px 24px',
        color: 'var(--color-text-muted)',
      }}
    >
      <p style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 16, color: 'var(--color-text)', margin: '0 0 8px' }}>
        {title}
      </p>
      <p style={{ fontSize: 14, margin: '0 auto 16px', maxWidth: 420, lineHeight: 1.5 }}>{description}</p>
      {action}
    </div>
  )
}
