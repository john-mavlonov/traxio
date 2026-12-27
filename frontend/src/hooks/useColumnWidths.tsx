import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'

/**
 * Persists user-resized column widths in localStorage and provides Excel-like drag-to-resize
 * handlers for table headers (<th>). Double-click a handle to reset that column to its default width.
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

  const getColStyle = useCallback(
    (colId: string, fallback?: number): CSSProperties | undefined => {
      const w = getWidth(colId, fallback)
      if (!w) return undefined
      return { width: `${w}px`, minWidth: `${w}px`, maxWidth: `${w}px` }
    },
    [getWidth],
  )

  const setWidth = useCallback((colId: string, px: number) => {
    const clamped = Math.max(56, Math.min(640, Math.round(px)))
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

  return { widths, getWidth, getColStyle, setWidth, resetWidth }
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
    // Always start from the ACTUAL rendered width in DOM so the column never jumps on mousedown
    const startW = th ? th.getBoundingClientRect().width : (currentWidth ?? 140)
    let moved = false
    setDragging(true)

    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - startX
      if (Math.abs(delta) > 2) moved = true
      onResize(colId, startW + delta)
    }

    const onUp = () => {
      setDragging(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      if (moved) {
        // Suppress the trailing click event on <th> so releasing a drag never triggers column sorting
        const swallowClick = (ev: MouseEvent) => {
          ev.preventDefault()
          ev.stopPropagation()
        }
        window.addEventListener('click', swallowClick, true)
        window.setTimeout(() => window.removeEventListener('click', swallowClick, true), 60)
      }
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
      onMouseDown={onMouseDown}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onReset(colId)
      }}
      className="absolute top-0 right-0 h-full w-2.5 cursor-col-resize select-none z-20 flex items-center justify-end pr-0.5 group/resizer"
    >
      <span
        className={`w-[2px] h-4 rounded-full transition-colors ${
          dragging
            ? 'bg-[#3B82F6] h-5'
            : 'bg-transparent group-hover/resizer:bg-[#3B82F6]/80'
        }`}
      />
    </span>
  )
}
