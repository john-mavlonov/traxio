import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Persists user-resized column widths in localStorage and provides drag-to-resize handlers
 * for table headers (<th>). Double-click a handle to reset that column to its default width.
 */
export function useColumnWidths(storageKey: string, defaults: Record<string, number> = {}) {
  const [widths, setWidths] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') return parsed
      }
    } catch {
      // ignore
    }
    return {}
  })

  const defaultsRef = useRef(defaults)
  defaultsRef.current = defaults

  useEffect(() => {
    try {
      if (Object.keys(widths).length === 0) {
        localStorage.removeItem(storageKey)
      } else {
        localStorage.setItem(storageKey, JSON.stringify(widths))
      }
    } catch {
      // ignore
    }
  }, [storageKey, widths])

  const getWidth = useCallback(
    (colId: string, fallback?: number): number | undefined => {
      if (typeof widths[colId] === 'number') return widths[colId]
      if (typeof defaultsRef.current[colId] === 'number') return defaultsRef.current[colId]
      return fallback
    },
    [widths],
  )

  const setWidth = useCallback((colId: string, px: number) => {
    const clamped = Math.max(64, Math.min(540, Math.round(px)))
    setWidths((prev) => ({ ...prev, [colId]: clamped }))
  }, [])

  const resetWidth = useCallback((colId: string) => {
    setWidths((prev) => {
      if (!(colId in prev)) return prev
      const next = { ...prev }
      delete next[colId]
      return next
    })
  }, [])

  return { widths, getWidth, setWidth, resetWidth }
}

interface ResizeHandleProps {
  colId: string
  currentWidth?: number
  onResize: (colId: string, nextWidth: number) => void
  onReset: (colId: string) => void
}

export function ColumnResizeHandle({ colId, currentWidth, onResize, onReset }: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false)

  const onMouseDown = (e: React.MouseEvent<HTMLSpanElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const th = e.currentTarget.parentElement
    const startX = e.clientX
    const startW = currentWidth ?? th?.getBoundingClientRect().width ?? 140
    setDragging(true)

    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - startX
      onResize(colId, startW + delta)
    }
    const onUp = () => {
      setDragging(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <span
      role="separator"
      aria-orientation="vertical"
      title="Потяните для изменения ширины (двойной клик — сброс)"
      onMouseDown={onMouseDown}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onReset(colId)
      }}
      className={`absolute top-0 right-0 h-full w-2 -mr-1 cursor-col-resize select-none z-20 flex items-center justify-center group/resizer`}
    >
      <span
        className={`w-[2px] h-4 rounded-full transition-colors ${
          dragging
            ? 'bg-[#3B82F6] h-full'
            : 'bg-transparent group-hover/resizer:bg-[#3B82F6]/70'
        }`}
      />
    </span>
  )
}
