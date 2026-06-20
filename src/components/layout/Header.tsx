'use client'

import { useFiscalStore } from '@/application/store/useFiscalStore'

/**
 * Versão sem autenticação. Quando o módulo de auth (Supabase) for
 * implementado, este componente passa a mostrar e-mail do usuário +
 * logout, conforme RF-07.5/RF-07.6 — por ora, mostra só o estado da
 * sessão local para deixar claro que isso ainda não é a versão final.
 */
export function Header() {
  const documentCount = useFiscalStore((s) => s.documents.length)

  return (
    <header
      style={{
        height: 56,
        borderBottom: '1px solid var(--color-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 24px',
        fontSize: 13,
        color: 'var(--color-text-muted)',
      }}
    >
      <span>
        {documentCount > 0
          ? `${documentCount} documento${documentCount === 1 ? '' : 's'} na sessão`
          : 'Nenhum documento carregado ainda'}
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ width: 6, height: 6, borderRadius: 999, background: 'var(--color-debit)' }} />
        Sessão local — sem autenticação (fase atual)
      </span>
    </header>
  )
}
