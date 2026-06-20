'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/**
 * NAV array — per CONTRIBUTING.md, sempre conferir manualmente após
 * qualquer mudança aqui (bug histórico: um item nunca entrou no array
 * por causa de um find-and-replace que falhou silenciosamente).
 *
 * available=false para rotas ainda não implementadas (Explorador,
 * Temporal, Conformidade, Dossiê IA, Configurações) — aparecem
 * esmaecidas em vez de levar a um 404.
 */
const NAV = [
  { href: '/', label: 'Upload', available: true },
  { href: '/analysis', label: 'Apuração', available: true },
  { href: '/explorer', label: 'Explorador', available: true },
  { href: '/temporal', label: 'Temporal', available: true },
  { href: '/reports', label: 'Conformidade', available: true },
  { href: '/ai', label: 'Dossiê IA', available: false },
  { href: '/settings', label: 'Configurações', available: false },
] as const

export function Sidebar() {
  const pathname = usePathname()

  return (
    <nav
      style={{
        width: 220,
        flexShrink: 0,
        borderRight: '1px solid var(--color-border)',
        padding: '24px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      <div style={{ padding: '0 12px 24px', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 16 }}>
        Simples Apuração <span style={{ color: 'var(--color-accent)' }}>RTC</span>
      </div>

      {NAV.map((item) => {
        const isActive = pathname === item.href

        if (!item.available) {
          return (
            <span
              key={item.href}
              title="Ainda não implementado nesta fase"
              style={{
                padding: '9px 12px',
                borderRadius: 'var(--radius-sm)',
                fontSize: 14,
                color: 'var(--color-text-faint)',
                cursor: 'default',
              }}
            >
              {item.label}
            </span>
          )
        }

        return (
          <Link
            key={item.href}
            href={item.href}
            style={{
              padding: '9px 12px',
              borderRadius: 'var(--radius-sm)',
              fontSize: 14,
              fontWeight: isActive ? 600 : 400,
              color: isActive ? 'var(--color-text)' : 'var(--color-text-muted)',
              background: isActive ? 'var(--color-surface-raised)' : 'transparent',
              textDecoration: 'none',
            }}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
