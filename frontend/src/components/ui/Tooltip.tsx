import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

interface TooltipProps {
  content: React.ReactNode
  children: React.ReactNode
  className?: string
}

export function Tooltip({ content, children, className = '' }: TooltipProps) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<{ left: number; top: number; placeBelow: boolean } | null>(null)
  const anchorRef = useRef<HTMLSpanElement>(null)
  const touchTimerRef = useRef<number | null>(null)

  useLayoutEffect(() => {
    if (!open) return
    const update = () => {
      const el = anchorRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vpW = window.visualViewport ? window.visualViewport.width : window.innerWidth
      const placeBelow = rect.top < 48
      // Keep center clamped inside viewport so tooltips near screen edges never clip
      const clampedLeft = Math.max(76, Math.min(rect.left + rect.width / 2, vpW - 76))
      setCoords({
        left: clampedLeft,
        top: placeBelow ? rect.bottom + 8 : rect.top - 8,
        placeBelow,
      })
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const closeOnOutside = (e: TouchEvent | MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('touchstart', closeOnOutside, { passive: true })
    return () => {
      document.removeEventListener('touchstart', closeOnOutside)
      if (touchTimerRef.current) window.clearTimeout(touchTimerRef.current)
    }
  }, [open])

  return (
    <span
      ref={anchorRef}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onTouchStart={(e) => {
        e.stopPropagation()
        setOpen((prev) => {
          const next = !prev
          if (touchTimerRef.current) window.clearTimeout(touchTimerRef.current)
          if (next) {
            touchTimerRef.current = window.setTimeout(() => setOpen(false), 2400)
          }
          return next
        })
      }}
      className={`inline-flex items-center max-w-full min-w-0 ${className}`}
    >
      {children}
      {open &&
        coords &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: 'fixed',
              left: coords.left,
              top: coords.top,
              transform: coords.placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
              zIndex: 9999,
            }}
            className="pointer-events-none max-w-[calc(100vw-24px)] px-2.5 py-1.5 rounded-lg bg-[#0D111A] border border-[#2C3752] text-[11.5px] font-medium text-slate-100 shadow-2xl whitespace-nowrap truncate animate-in fade-in zoom-in-95 duration-75"
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  )
}
