'use client'

import { useCallback, useRef, useState, type DragEvent } from 'react'

interface UploadZoneProps {
  onFiles: (files: File[]) => void
  isProcessing: boolean
}

/**
 * Estilo "bandeja de entrada" — referência deliberada ao gesto físico de
 * colocar XMLs/lotes na mesa do contador. O traço tracejado e o canto
 * levemente arredondado imitam uma pasta de documentos, não um upload
 * genérico de SaaS.
 */
export function UploadZone({ onFiles, isProcessing }: UploadZoneProps) {
  const [isDragOver, setIsDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setIsDragOver(false)
      if (isProcessing) return
      const files = Array.from(e.dataTransfer.files)
      if (files.length > 0) onFiles(files)
    },
    [onFiles, isProcessing]
  )

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setIsDragOver(true)
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      onClick={() => !isProcessing && inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click()
      }}
      style={{
        border: `2px dashed ${isDragOver ? 'var(--color-accent)' : 'var(--color-border)'}`,
        borderRadius: 'var(--radius-lg)',
        padding: '56px 24px',
        textAlign: 'center',
        cursor: isProcessing ? 'wait' : 'pointer',
        background: isDragOver ? 'var(--color-accent-bg)' : 'var(--color-surface)',
        transition: 'background 0.15s ease, border-color 0.15s ease',
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".xml,.zip"
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          if (files.length > 0) onFiles(files)
          e.target.value = ''
        }}
      />
      <p style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 18, margin: '0 0 8px' }}>
        {isProcessing ? 'Processando…' : 'Solte os XMLs aqui'}
      </p>
      <p style={{ fontSize: 14, color: 'var(--color-text-muted)', margin: 0 }}>
        NF-e, NFC-e, CT-e ou NFS-e — arquivos .xml individuais ou um .zip com vários
      </p>
    </div>
  )
}
