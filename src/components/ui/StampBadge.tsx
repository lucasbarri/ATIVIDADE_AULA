interface StampBadgeProps {
  label: string
  tone: 'credit' | 'debit' | 'neutral'
}

/**
 * Elemento-assinatura da página de Apuração: um "carimbo" inspirado no
 * selo de autorização que aparece em todo protNFe/xMotivo ("Autorizado o
 * uso da NF-e") — todo contador reconhece esse visual instintivamente.
 * Usado para comunicar a posição (credora/devedora) em vez de um badge
 * genérico de status.
 */
export function StampBadge({ label, tone }: StampBadgeProps) {
  const color = tone === 'credit' ? 'var(--color-credit)' : tone === 'debit' ? 'var(--color-debit)' : 'var(--color-text-muted)'

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: `2px dashed ${color}`,
        borderRadius: 'var(--radius-md)',
        color,
        fontFamily: 'var(--font-mono)',
        fontWeight: 600,
        fontSize: 13,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        padding: '8px 16px',
        transform: 'rotate(-3deg)',
        userSelect: 'none',
      }}
    >
      {label}
    </div>
  )
}
