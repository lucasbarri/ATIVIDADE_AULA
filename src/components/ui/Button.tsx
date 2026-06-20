import type { ButtonHTMLAttributes } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary'
}

export function Button({ variant = 'primary', style, ...rest }: ButtonProps) {
  const isPrimary = variant === 'primary'
  return (
    <button
      {...rest}
      style={{
        fontFamily: 'var(--font-display)',
        fontWeight: 600,
        fontSize: 14,
        padding: '10px 18px',
        borderRadius: 'var(--radius-md)',
        border: isPrimary ? 'none' : '1px solid var(--color-border)',
        background: isPrimary ? 'var(--color-accent)' : 'transparent',
        color: isPrimary ? 'var(--color-accent-ink)' : 'var(--color-text)',
        cursor: rest.disabled ? 'not-allowed' : 'pointer',
        opacity: rest.disabled ? 0.5 : 1,
        transition: 'opacity 0.15s ease, transform 0.1s ease',
        ...style,
      }}
    >
      {rest.children}
    </button>
  )
}
