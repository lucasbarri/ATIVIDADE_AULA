import type { Metadata } from 'next'
import { Sidebar } from '@/components/layout/Sidebar'
import { Header } from '@/components/layout/Header'
import './globals.css'

export const metadata: Metadata = {
  title: 'Simples Apuração RTC',
  description: 'Apuração de créditos e débitos de IBS/CBS — Reforma Tributária do Consumo (LC 214/2025)',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <div style={{ display: 'flex', minHeight: '100vh' }}>
          <Sidebar />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <Header />
            <main style={{ flex: 1, padding: 32, overflow: 'auto' }}>{children}</main>
          </div>
        </div>
      </body>
    </html>
  )
}
