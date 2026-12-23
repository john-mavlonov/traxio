import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, X } from 'lucide-react'
import type { SelectOption } from './CustomSelect'

interface HybridComboboxProps {
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  onEnter?: () => void
  onAsyncSearch?: (query: string) => Promise<SelectOption[]>
  placeholder?: string
}

/**
 * Combobox in TRAXIO dark style:
 * - Lets user pick from a searchable list of options (countries, cities, models, offers, etc.)
 * - Supports live server-side search (e.g. all world GeoLite2 regions & cities in RU/EN)
 * - ALSO lets user type & use ANY custom free-text value even if it's not in the list
 */
export function HybridCombobox({
  value,
  options,
  onChange,
  onEnter,
  onAsyncSearch,
  placeholder = 'Выберите из списка или введите своё...',
}: HybridComboboxProps) {
  const [open, setOpen] = useState(false)
  const [asyncOptions, setAsyncOptions] = useState<SelectOption[]>([])
  const [style, setStyle] = useState<React.CSSProperties | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open || !onAsyncSearch) return
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const res = await onAsyncSearch(value)
        if (!cancelled) setAsyncOptions(res)
      } catch {
        // ignore
      }
    }, value.trim() ? 150 : 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, value, onAsyncSearch])

  const merged = (() => {
    const seen = new Set<string>()
    const out: SelectOption[] = []
    const pushList = (list: SelectOption[]) => {
      for (const o of list) {
        const k = o.value.toLowerCase()
        if (seen.has(k)) continue
        seen.add(k)
        out.push(o)
      }
    }
    if (onAsyncSearch && value.trim() && asyncOptions.length > 0) {
      pushList(asyncOptions)
      pushList(options)
    } else {
      pushList(options)
      pushList(asyncOptions)
    }
    return out
  })()

  const q = value.trim().toLowerCase()
  const filtered = q
    ? merged.filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          o.value.toLowerCase().includes(q) ||
          (o.sublabel && o.sublabel.toLowerCase().includes(q)),
      )
    : merged

  useLayoutEffect(() => {
    if (!open) {
      setStyle(null)
      return
    }
    const update = () => {
      const el = wrapRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vv = window.visualViewport
      const vpW = vv ? vv.width : window.innerWidth
      const vpH = vv ? vv.height : window.innerHeight
      const vpTop = vv ? vv.offsetTop : 0
      const vpBottom = vpTop + vpH
      const margin = 8
      const width = Math.min(Math.max(rect.width, 220), Math.max(180, vpW - margin * 2))
      const left = Math.max(margin, Math.min(rect.left, vpW - width - margin))
      const spaceBelow = Math.max(0, vpBottom - rect.bottom - margin)
      const spaceAbove = Math.max(0, rect.top - vpTop - margin)
      const openUp = spaceBelow < 220 && spaceAbove > spaceBelow
      const maxHeight = Math.max(140, Math.min(300, (openUp ? spaceAbove : spaceBelow) - 6))

      if (openUp) {
        setStyle({
          position: 'fixed',
          left,
          bottom: Math.max(margin, window.innerHeight - rect.top + 6),
          width,
          maxHeight,
          zIndex: 9999,
        })
      } else {
        setStyle({
          position: 'fixed',
          left,
          top: Math.max(margin, rect.bottom + 6),
          width,
          maxHeight,
          zIndex: 9999,
        })
      }
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('resize', update)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (wrapRef.current?.contains(t) || menuRef.current?.contains(t)) return
      setOpen(false)
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onEsc)
    }
  }, [open])

  return (
    <div ref={wrapRef} className="relative w-full min-w-0">
      <input
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value)
          if (!open) setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            setOpen(false)
            onEnter?.()
          }
        }}
        placeholder={placeholder}
        className="w-full min-w-0 h-9.5 pl-3 pr-14 rounded-lg bg-[#0A0D14] border border-[#1E2638] focus:border-[#3B82F6] text-[12.5px] text-white placeholder-slate-500 focus:outline-none"
      />
      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
        {value && (
          <button
            type="button"
            aria-label="Очистить"
            onClick={() => onChange('')}
            className="w-6 h-6 flex items-center justify-center rounded text-slate-500 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          aria-label="Открыть список"
          onClick={() => setOpen((v) => !v)}
          className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-white cursor-pointer"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180 text-[#60A5FA]' : ''}`} />
        </button>
      </div>

      {open &&
        style &&
        (merged.length > 0 || Boolean(onAsyncSearch)) &&
        createPortal(
          <div
            ref={menuRef}
            style={style}
            className="flex flex-col bg-[#0D111A] border border-[#2C3752] rounded-xl shadow-2xl overflow-hidden overscroll-contain"
          >
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-1.5 space-y-0.5">
              {filtered.length === 0 ? (
                <div className="px-2.5 py-2 text-[12px] text-slate-400">
                  Нет в списке — будет использовано введённое значение <span className="font-mono text-white">«{value}»</span>
                </div>
              ) : (
                filtered.slice(0, 120).map((opt) => {
                  const isSelected = opt.value.toLowerCase() === q
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value)
                        setOpen(false)
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-[12.5px] transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#3B82F6]/15 text-[#60A5FA] font-medium'
                          : 'text-slate-200 hover:bg-[#161C2C]'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {opt.value !== opt.label && (
                          <span className="font-mono text-[10.5px] text-slate-500">{opt.value}</span>
                        )}
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#3B82F6]" />}
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
