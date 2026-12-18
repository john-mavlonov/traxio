import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

interface CopyableTextProps {
  text: string
  display?: string
  className?: string
  mono?: boolean
  maxWidthClass?: string
}

/**
 * Inline copyable text with instant green check feedback.
 * Stops click propagation so it can be safely placed inside clickable table rows.
 */
export function CopyableText({
  text,
  display,
  className = '',
  mono = true,
  maxWidthClass = 'max-w-[180px]',
}: CopyableTextProps) {
  const [copied, setCopied] = useState(false)

  if (!text) return <span className="text-slate-500">—</span>

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation()
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1400)
  }

  return (
    <span className={`group/copy inline-flex items-center gap-1.5 min-w-0 ${className}`}>
      <span title={text} className={`truncate ${mono ? 'font-mono' : ''} ${maxWidthClass}`}>
        {display ?? text}
      </span>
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
