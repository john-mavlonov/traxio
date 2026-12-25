import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Tooltip } from './Tooltip'
import { formatCompactIP } from './TruncatedCell'

interface CopyableTextProps {
  text: string
  display?: string
  className?: string
  mono?: boolean
  maxWidth?: number
  maxWidthClass?: string
  compactIP?: boolean
}

/**
 * Inline copyable text with instant green check feedback and styled Tooltip for full value.
 * Stops click propagation so it can be safely placed inside clickable table rows.
 */
export function CopyableText({
  text,
  display,
  className = '',
  mono = true,
  maxWidth,
  maxWidthClass = 'max-w-[160px]',
  compactIP = false,
}: CopyableTextProps) {
  const [copied, setCopied] = useState(false)

  if (!text) return <span className="text-slate-500">—</span>

  const shown = display ?? (compactIP ? formatCompactIP(text) : text)
  const needsTooltip = shown !== text || text.length > 16

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation()
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1400)
  }

  const labelSpan = (
    <span
      className={`block truncate ${mono ? 'font-mono' : ''} ${maxWidth ? '' : maxWidthClass}`}
      style={maxWidth ? { maxWidth: `${Math.max(48, maxWidth - 26)}px` } : undefined}
    >
      {shown}
    </span>
  )

  return (
    <span className={`group/copy inline-flex items-center gap-1 min-w-0 ${className}`}>
      {needsTooltip ? (
        <Tooltip content={<span className="break-all font-mono text-[11.5px]">{text}</span>}>
          {labelSpan}
        </Tooltip>
      ) : (
        labelSpan
      )}
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Скопировать ${text}`}
        title={copied ? 'Скопировано!' : 'Скопировать'}
        className={`w-6 h-6 sm:w-5 sm:h-5 inline-flex items-center justify-center rounded transition-all shrink-0 cursor-pointer ${
          copied
            ? 'text-[#10B981] bg-[#10B981]/15 opacity-100'
            : 'text-slate-500 hover:text-white hover:bg-[#1E2638] opacity-70 sm:opacity-0 sm:group-hover/copy:opacity-100 focus-visible:opacity-100'
        }`}
      >
        {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      </button>
    </span>
  )
}
