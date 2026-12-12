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

  useLayoutEffect(() => {
    if (!open) return
    const update = () => {
      const el = anchorRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const placeBelow = rect.top < 48
      setCoords({
        left: rect.left + rect.width / 2,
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
    const closeOnTouch = (e: TouchEvent | MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('touchstart', closeOnTouch, { passive: true })
    return () => document.removeEventListener('touchstart', closeOnTouch)
  }, [open])

  return (
    <span
      ref={anchorRef}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onTouchStart={(e) => {
        e.stopPropagation()
        setOpen((v) => !v)
      }}
      className={`inline-flex items-center ${className}`}
    >
      {children}
      {open &&
        coords &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              left: coords.left,
              top: coords.top,
              transform: coords.placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
              zIndex: 9999,
            }}
            className="pointer-events-none px-2.5 py-1.5 rounded-lg bg-[#0D111A] border border-[#2C3752] text-[11.5px] font-medium text-slate-100 shadow-2xl whitespace-nowrap animate-in fade-in zoom-in-95 duration-75"
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  )
}
