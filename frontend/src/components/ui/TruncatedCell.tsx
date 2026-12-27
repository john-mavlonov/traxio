import { useRef, useState } from 'react'
import { Tooltip } from './Tooltip'

/**
 * Shortens long IPv6 addresses in the middle (e.g. 2001:42d8:…:d4ac)
 * while keeping IPv4 addresses untouched. Full address is always preserved for tooltip & copy.
 */
export function formatCompactIP(ip: string): string {
  const clean = (ip || '').trim()
  if (!clean || !clean.includes(':') || clean.length <= 18) return clean
  const parts = clean.split(':').filter(Boolean)
  if (parts.length >= 4) {
    return `${parts[0]}:${parts[1]}:…:${parts[parts.length - 1]}`
  }
  return `${clean.slice(0, 10)}…${clean.slice(-5)}`
}

interface TruncatedCellProps {
  text?: string | null
  display?: string
  maxWidth?: number
  maxWidthClass?: string
  className?: string
  mono?: boolean
  tooltipThreshold?: number
}

/**
 * Single-line truncated table cell with our styled Tooltip on hover/tap
 * ONLY when the value is compacted or actually clipped (scrollWidth > clientWidth).
 */
export function TruncatedCell({
  text,
  display,
  maxWidth,
  maxWidthClass = 'max-w-[170px]',
  className = '',
  mono = false,
}: TruncatedCellProps) {
  const raw = (text ?? '').trim()
  const spanRef = useRef<HTMLSpanElement>(null)
  const [clipped, setClipped] = useState(false)

  if (!raw || raw === '—') {
    return <span className="text-slate-500">—</span>
  }
  const shown = display ?? raw
  const isCompacted = shown !== raw

  const checkClipped = () => {
    const el = spanRef.current
    if (el) {
      setClipped(el.scrollWidth > el.clientWidth + 1)
    }
  }

  return (
    <Tooltip
      content={<span className="break-all font-mono text-[11.5px]">{raw}</span>}
      disabled={!isCompacted && !clipped}
      className="max-w-full min-w-0"
    >
      <span
        ref={spanRef}
        onMouseEnter={checkClipped}
        className={`block truncate ${mono ? 'font-mono' : ''} ${maxWidth ? '' : maxWidthClass} ${className}`}
        style={maxWidth ? { maxWidth: `${maxWidth}px` } : undefined}
      >
        {shown}
      </span>
    </Tooltip>
  )
}

interface TableHeaderLabelProps {
  label: string
  fullLabel?: string
  className?: string
}

/**
 * Truncatable table header label that shows our styled Tooltip ONLY when
 * the label is abbreviated (fullLabel !== label) OR actually truncated (scrollWidth > clientWidth).
 */
export function TableHeaderLabel({ label, fullLabel, className = '' }: TableHeaderLabelProps) {
  const full = fullLabel || label
  const isAbbreviated = full !== label
  const spanRef = useRef<HTMLSpanElement>(null)
  const [clipped, setClipped] = useState(false)

  const checkClipped = () => {
    const el = spanRef.current
    if (el) {
      setClipped(el.scrollWidth > el.clientWidth + 1)
    }
  }

  return (
    <Tooltip content={full} disabled={!isAbbreviated && !clipped} className="max-w-full min-w-0">
      <span ref={spanRef} onMouseEnter={checkClipped} className={`block max-w-full truncate ${className}`}>
        {label}
      </span>
    </Tooltip>
  )
}
