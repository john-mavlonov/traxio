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
 * whenever the value is long or compacted. Prevents long values from stretching columns.
 */
export function TruncatedCell({
  text,
  display,
  maxWidth,
  maxWidthClass = 'max-w-[170px]',
  className = '',
  mono = false,
  tooltipThreshold = 18,
}: TruncatedCellProps) {
  const raw = (text ?? '').trim()
  if (!raw || raw === '—') {
    return <span className="text-slate-500">—</span>
  }
  const shown = display ?? raw
  const needsTooltip = shown !== raw || raw.length > tooltipThreshold

  const span = (
    <span
      className={`block truncate ${mono ? 'font-mono' : ''} ${maxWidth ? '' : maxWidthClass} ${className}`}
      style={maxWidth ? { maxWidth: `${maxWidth}px` } : undefined}
    >
      {shown}
    </span>
  )

  if (!needsTooltip) return span

  return (
    <Tooltip content={<span className="break-all font-mono text-[11.5px]">{raw}</span>} className="max-w-full min-w-0">
      {span}
    </Tooltip>
  )
}

interface TableHeaderLabelProps {
  label: string
  fullLabel?: string
  className?: string
}

/**
 * Truncatable table header label that shows our styled Tooltip with the full column name
 * (especially helpful when headers are abbreviated or columns are narrowed by dragging).
 */
export function TableHeaderLabel({ label, fullLabel, className = '' }: TableHeaderLabelProps) {
  const full = fullLabel || label
  const span = <span className={`block max-w-full truncate ${className}`}>{label}</span>
  if (full === label && label.length <= 8) return span
  return (
    <Tooltip content={full} className="max-w-full min-w-0">
      {span}
    </Tooltip>
  )
}
