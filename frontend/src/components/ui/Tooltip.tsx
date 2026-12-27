import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

interface TooltipProps {
  content: React.ReactNode
  children: React.ReactNode
  className?: string
  disabled?: boolean
}

export function Tooltip({ content, children, className = '', disabled = false }: TooltipProps) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<{ left: number; top: number; placeBelow: boolean; ready: boolean } | null>(null)
  const anchorRef = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const touchTimerRef = useRef<number | null>(null)

  useLayoutEffect(() => {
    if (!open || disabled) return
    const update = () => {
      const el = anchorRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vpW = window.visualViewport ? window.visualViewport.width : window.innerWidth
      const tipEl = tipRef.current
      const tipW = tipEl ? tipEl.offsetWidth : 0
      const tipH = tipEl ? tipEl.offsetHeight : 32
      const placeBelow = rect.top < tipH + 16
      const idealLeft = rect.left + rect.width / 2 - tipW / 2
      const clampedLeft = Math.max(12, Math.min(idealLeft, vpW - tipW - 12))
      setCoords({
        left: clampedLeft,
        top: placeBelow ? rect.bottom + 8 : rect.top - 8,
        placeBelow,
        ready: tipW > 0,
      })
    }
    update()
    const raf = window.requestAnimationFrame(update)
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [open, disabled, content])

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

  if (disabled || content === null || content === undefined || content === '') {
    return <span className={`inline-flex items-center max-w-full min-w-0 ${className}`}>{children}</span>
  }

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
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            style={{
              position: 'fixed',
              left: coords ? coords.left : 12,
              top: coords ? coords.top : -9999,
              transform: coords?.placeBelow ? 'translateY(0)' : 'translateY(-100%)',
              opacity: coords?.ready ? 1 : 0,
              zIndex: 9999,
            }}
            className="pointer-events-none max-w-[min(420px,calc(100vw-24px))] px-2.5 py-1.5 rounded-lg bg-[#0D111A] border border-[#2C3752] text-[11.5px] font-medium text-slate-100 shadow-2xl whitespace-normal break-words leading-snug transition-opacity duration-75"
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  )
}
