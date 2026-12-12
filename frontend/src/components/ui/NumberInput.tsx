import { useEffect, useState } from 'react'
import { Minus, Plus } from 'lucide-react'

interface NumberInputProps {
  value: number
  onChange: (val: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
  prefix?: string
  placeholder?: string
  className?: string
  size?: 'sm' | 'md'
  showSteppers?: boolean
}

function clamp(n: number, min?: number, max?: number): number {
  let out = n
  if (min !== undefined && out < min) out = min
  if (max !== undefined && out > max) out = max
  return out
}

function roundStep(n: number, step: number): number {
  const dec = (String(step).split('.')[1] || '').length
  return dec > 0 ? Number(n.toFixed(dec)) : Math.round(n)
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  prefix,
  placeholder,
  className = '',
  size = 'md',
  showSteppers = true,
}: NumberInputProps) {
  const [draft, setDraft] = useState<string>(Number.isFinite(value) ? String(value) : '')
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) {
      setDraft(Number.isFinite(value) ? String(value) : '')
    }
  }, [value, focused])

  const commit = (raw: string) => {
    const normalized = raw.replace(',', '.').trim()
    if (normalized === '' || normalized === '-' || normalized === '.') {
      const fallback = min !== undefined ? Math.max(0, min) : 0
      setDraft(String(fallback))
      onChange(fallback)
      return
    }
    const parsed = parseFloat(normalized)
    if (Number.isNaN(parsed)) {
      setDraft(String(value))
      return
    }
    const next = roundStep(clamp(parsed, min, max), step)
    setDraft(String(next))
    onChange(next)
  }

  const bump = (dir: -1 | 1) => {
    const base = Number.isFinite(value) ? value : 0
    const next = roundStep(clamp(base + dir * step, min, max), step)
    setDraft(String(next))
    onChange(next)
  }

  const hClass = size === 'sm' ? 'h-8' : 'h-9.5'
  const btnW = size === 'sm' ? 'w-7' : 'w-8'

  return (
    <div
      className={`inline-flex items-center ${hClass} rounded-lg bg-[#0D121D] border transition-colors overflow-hidden ${
        focused ? 'border-[#3B82F6] ring-1 ring-[#3B82F6]/25' : 'border-[#1E2638] hover:border-[#2C3752]'
      } ${className}`}
    >
      {showSteppers && (
        <button
          type="button"
          tabIndex={-1}
          onClick={() => bump(-1)}
          disabled={min !== undefined && value <= min}
          className={`${btnW} h-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#161C2C] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0 border-r border-[#1E2638]/70`}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
      )}

      {prefix && (
        <span className="pl-2.5 text-[12px] font-mono text-slate-500 select-none shrink-0">{prefix}</span>
      )}

      <input
        type="text"
        inputMode="decimal"
        value={draft}
        placeholder={placeholder}
        onFocus={(e) => {
          setFocused(true)
          e.target.select()
        }}
        onBlur={() => {
          setFocused(false)
          commit(draft)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault()
            bump(1)
          } else if (e.key === 'ArrowDown') {
            e.preventDefault()
            bump(-1)
          } else if (e.key === 'Enter') {
            commit(draft)
          }
        }}
        onChange={(e) => {
          const raw = e.target.value
          // Allow only digits, dot, comma, leading minus
          if (!/^-?\d*[.,]?\d*$/.test(raw)) return
          // Prevent leading zero like "0100" while typing (allow "0" or "0.5")
          const cleaned = raw.replace(/^(-?)0+(\d)/, '$1$2')
          setDraft(cleaned)
          const parsed = parseFloat(cleaned.replace(',', '.'))
          if (!Number.isNaN(parsed)) {
            onChange(clamp(parsed, min, max))
          }
        }}
        className="w-full min-w-[36px] h-full px-2 bg-transparent font-mono text-[13px] tabular-nums text-white text-center focus:outline-none"
      />

      {suffix && (
        <span className="pr-2.5 text-[12px] font-mono text-slate-400 select-none shrink-0">{suffix}</span>
      )}

      {showSteppers && (
        <button
          type="button"
          tabIndex={-1}
          onClick={() => bump(1)}
          disabled={max !== undefined && value >= max}
          className={`${btnW} h-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#161C2C] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0 border-l border-[#1E2638]/70`}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  )
}
