import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search, X, Plus } from 'lucide-react'
import { isFinePointer } from '../../utils/scrollLock'

function usePortalDropdown(
  anchorRef: React.RefObject<HTMLElement | null>,
  open: boolean,
  minWidth = 200,
) {
  const [style, setStyle] = useState<React.CSSProperties | null>(null)

  useLayoutEffect(() => {
    if (!open) {
      setStyle(null)
      return
    }
    const update = () => {
      const el = anchorRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vv = window.visualViewport
      const vpW = vv ? vv.width : window.innerWidth
      const vpH = vv ? vv.height : window.innerHeight
      const vpTop = vv ? vv.offsetTop : 0
      const vpBottom = vpTop + vpH
      const margin = 8

      const width = Math.min(Math.max(rect.width, minWidth), Math.max(180, vpW - margin * 2))
      const left = Math.max(margin, Math.min(rect.left, vpW - width - margin))

      const spaceBelow = Math.max(0, vpBottom - rect.bottom - margin)
      const spaceAbove = Math.max(0, rect.top - vpTop - margin)
      const openUp = spaceBelow < 240 && spaceAbove > spaceBelow
      const available = openUp ? spaceAbove : spaceBelow
      const maxHeight = Math.max(140, Math.min(360, available - 6))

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
    window.visualViewport?.addEventListener('scroll', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
    }
  }, [anchorRef, open, minWidth])

  return style
}

export interface SelectOption {
  value: string
  label: string
  sublabel?: string
  badge?: string
}

interface CustomSelectProps {
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  placeholder?: string
  searchable?: boolean
  className?: string
  icon?: React.ReactNode
}

export function CustomSelect({
  value,
  options,
  onChange,
  placeholder = 'Выбрать...',
  searchable = false,
  className = '',
  icon,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const portalStyle = usePortalDropdown(rootRef, open, 200)

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onEsc)
    }
  }, [])

  const selected = options.find((o) => o.value === value)
  const filtered = query.trim()
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(query.toLowerCase()) ||
          o.value.toLowerCase().includes(query.toLowerCase()),
      )
    : options

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border text-[13px] flex items-center justify-between gap-2 transition-all cursor-pointer ${
          open
            ? 'border-[#3B82F6] ring-2 ring-[#3B82F6]/15 text-white'
            : 'border-[#1E2638] hover:border-[#2C3752] text-slate-200'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {icon && <span className="text-slate-400 shrink-0">{icon}</span>}
          <span className="truncate whitespace-nowrap leading-none">
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#60A5FA]' : ''
          }`}
        />
      </button>

      {open &&
        portalStyle &&
        createPortal(
          <div
            ref={menuRef}
            style={portalStyle}
            className="flex flex-col bg-[#0D111A] border border-[#2C3752] rounded-xl shadow-2xl overflow-hidden overscroll-contain animate-in fade-in zoom-in-95 duration-100"
          >
            {searchable && (
              <div className="p-2 border-b border-[#1E2638] shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={(el) => {
                      if (el && isFinePointer()) el.focus({ preventScroll: true })
                    }}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Поиск..."
                    className="w-full h-9 sm:h-8 pl-8 pr-2.5 rounded-lg bg-[#111622] border border-[#1E2638] focus:border-[#3B82F6] text-[12.5px] text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-1.5 space-y-0.5">
              {filtered.length === 0 ? (
                <div className="px-3 py-3 text-center text-[12px] text-slate-500">Ничего не найдено</div>
              ) : (
                filtered.map((opt) => {
                  const isSelected = opt.value === value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value)
                        setOpen(false)
                        setQuery('')
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-[13px] transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#3B82F6]/15 text-[#60A5FA] font-medium'
                          : 'text-slate-200 hover:bg-[#161C2C]'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />}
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

interface MultiSelectProps {
  values: string[]
  options: SelectOption[]
  onChange: (values: string[]) => void
  placeholder?: string
  allowCustomAdd?: boolean
  customAddLabel?: string
  onAddCustomOption?: (option: SelectOption) => void
  onAsyncSearch?: (query: string) => Promise<SelectOption[]>
  maxHeightClass?: string
}

export function MultiSelect({
  values,
  options,
  onChange,
  placeholder = 'Выберите из списка...',
  allowCustomAdd = false,
  customAddLabel = 'Добавить свой вариант в список',
  onAddCustomOption,
  onAsyncSearch,
  maxHeightClass = 'max-h-64',
}: MultiSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [asyncOptions, setAsyncOptions] = useState<SelectOption[]>([])
  const [asyncLoading, setAsyncLoading] = useState(false)
  const [knownLabels, setKnownLabels] = useState<Record<string, SelectOption>>({})
  const [addingCustom, setAddingCustom] = useState(false)
  const [customLabel, setCustomLabel] = useState('')
  const [customValue, setCustomValue] = useState('')
  const [dragVal, setDragVal] = useState<string | null>(null)
  const [dragOverVal, setDragOverVal] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const portalStyle = usePortalDropdown(rootRef, open, 240)

  useEffect(() => {
    if (!open || !onAsyncSearch) return
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setAsyncLoading(true)
      try {
        const res = await onAsyncSearch(query)
        if (!cancelled) {
          setAsyncOptions(res)
          if (res.length > 0) {
            setKnownLabels((prev) => {
              const next = { ...prev }
              for (const item of res) {
                next[item.value] = item
              }
              return next
            })
          }
        }
      } catch {
        // ignore network hiccup
      } finally {
        if (!cancelled) setAsyncLoading(false)
      }
    }, query.trim() ? 150 : 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, query, onAsyncSearch])

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false)
        setAddingCustom(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        setAddingCustom(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onEsc)
    }
  }, [])

  const toggle = (val: string) => {
    if (values.includes(val)) {
      onChange(values.filter((v) => v !== val))
    } else {
      onChange([...values, val])
    }
  }

  const remove = (e: React.MouseEvent, val: string) => {
    e.stopPropagation()
    onChange(values.filter((v) => v !== val))
  }

  const clearAll = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange([])
  }

  const handleSaveCustom = () => {
    const label = customLabel.trim()
    const val = customValue.trim()
    if (!label || !val) return
    const newOpt: SelectOption = { value: val, label, badge: 'Свой' }
    onAddCustomOption?.(newOpt)
    if (!values.includes(val)) {
      onChange([...values, val])
    }
    setCustomLabel('')
    setCustomValue('')
    setAddingCustom(false)
  }

  const mergedOptions = (() => {
    const seen = new Set<string>()
    const out: SelectOption[] = []
    const pushList = (list: SelectOption[]) => {
      for (const o of list) {
        const key = o.value.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        out.push(o)
      }
    }
    if (onAsyncSearch && query.trim() && asyncOptions.length > 0) {
      pushList(asyncOptions)
      pushList(options)
    } else {
      pushList(options)
      pushList(asyncOptions)
    }
    return out
  })()

  const filtered = query.trim()
    ? mergedOptions.filter(
        (o) =>
          o.label.toLowerCase().includes(query.toLowerCase()) ||
          o.value.toLowerCase().includes(query.toLowerCase()) ||
          (o.sublabel && o.sublabel.toLowerCase().includes(query.toLowerCase())),
      )
    : mergedOptions

  const optionMap = new Map<string, SelectOption>([
    ...Object.entries(knownLabels),
    ...mergedOptions.map((o): [string, SelectOption] => [o.value, o]),
  ])

  return (
    <div ref={rootRef} className="relative">
      <div
        onClick={() => setOpen((v) => !v)}
        className={`min-h-[40px] px-2.5 py-1.5 rounded-lg bg-[#0D121D] border flex items-center justify-between gap-2 transition-all cursor-pointer ${
          open
            ? 'border-[#3B82F6] ring-2 ring-[#3B82F6]/15'
            : 'border-[#1E2638] hover:border-[#2C3752]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
          {values.length === 0 ? (
            <span className="text-[13px] text-slate-500 px-1">{placeholder}</span>
          ) : (
            values.map((val) => {
              const opt = optionMap.get(val)
              const isUnknown = val === '__unknown__'
              const isDragging = dragVal === val
              const isDragOver = dragOverVal === val && dragVal !== val
              return (
                <span
                  key={val}
                  draggable
                  title="Перетащите, чтобы изменить порядок"
                  onClick={(e) => e.stopPropagation()}
                  onDragStart={(e) => {
                    e.stopPropagation()
                    setDragVal(val)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', val)
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (dragVal && dragVal !== val) setDragOverVal(val)
                  }}
                  onDragLeave={() => {
                    if (dragOverVal === val) setDragOverVal(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    const fromVal = dragVal || e.dataTransfer.getData('text/plain')
                    if (fromVal && fromVal !== val) {
                      const next = [...values]
                      const fromIdx = next.indexOf(fromVal)
                      const toIdx = next.indexOf(val)
                      if (fromIdx !== -1 && toIdx !== -1) {
                        const [moved] = next.splice(fromIdx, 1)
                        next.splice(toIdx, 0, moved)
                        onChange(next)
                      }
                    }
                    setDragVal(null)
                    setDragOverVal(null)
                  }}
                  onDragEnd={() => {
                    setDragVal(null)
                    setDragOverVal(null)
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[12px] border select-none cursor-grab active:cursor-grabbing transition-all ${
                    isDragging ? 'opacity-45 scale-95' : ''
                  } ${
                    isDragOver
                      ? 'border-[#3B82F6] ring-1 ring-[#3B82F6] bg-[#3B82F6]/20 text-white'
                      : isUnknown
                        ? 'bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#FBBF24]'
                        : 'bg-[#172033] border-[#2C3752] hover:border-[#3B82F6]/60 text-slate-100'
                  }`}
                >
                  <span className="truncate max-w-[200px]">{opt ? opt.label : val}</span>
                  <button
                    type="button"
                    onClick={(e) => remove(e, val)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )
            })
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {values.length > 0 && (
            <button
              type="button"
              onClick={clearAll}
              title="Очистить всё"
              className="p-1 rounded text-slate-500 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${
              open ? 'rotate-180 text-[#60A5FA]' : ''
            }`}
          />
        </div>
      </div>

      {open &&
        portalStyle &&
        createPortal(
          <div
            ref={menuRef}
            style={portalStyle}
            className="flex flex-col bg-[#0D111A] border border-[#2C3752] rounded-xl shadow-2xl overflow-hidden overscroll-contain"
          >
          <div className="p-2 border-b border-[#1E2638] shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={(el) => {
                  if (el && isFinePointer()) el.focus({ preventScroll: true })
                }}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск по списку..."
                className="w-full h-9 sm:h-8 pl-8 pr-2.5 rounded-lg bg-[#111622] border border-[#1E2638] focus:border-[#3B82F6] text-[12.5px] text-white placeholder-slate-500 focus:outline-none"
              />
            </div>
          </div>

          <div className={`flex-1 min-h-0 ${maxHeightClass} overflow-y-auto overscroll-contain p-1.5 space-y-0.5`}>
            {filtered.length === 0 ? (
              <div className="px-3 py-3 text-center text-[12px] text-slate-500">
                {asyncLoading ? 'Поиск по базе GeoIP...' : 'Совпадений нет'}
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = values.includes(opt.value)
                const isUnknown = opt.value === '__unknown__'
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggle(opt.value)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-[12.5px] transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#3B82F6]/15 text-[#60A5FA]'
                        : 'text-slate-200 hover:bg-[#161C2C]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                          isSelected
                            ? 'bg-[#3B82F6] border-[#3B82F6] text-white'
                            : 'border-[#2C3752] bg-[#0A0D14]'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                      <span className={`truncate ${isUnknown ? 'text-[#FBBF24] font-medium' : ''}`}>
                        {opt.label}
                      </span>
                      {opt.badge && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#3B82F6]/15 text-[#60A5FA]">
                          {opt.badge}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">
                      {opt.sublabel || (opt.value !== opt.label ? opt.value : '')}
                    </span>
                  </button>
                )
              })
            )}
          </div>

          {allowCustomAdd && (
            <div className="border-t border-[#1E2638] p-2 bg-[#0A0D14]/70 shrink-0">
              {!addingCustom ? (
                <button
                  type="button"
                  onClick={() => setAddingCustom(true)}
                  className="w-full flex items-center justify-center gap-1.5 h-8 rounded-lg border border-dashed border-[#2C3752] hover:border-[#3B82F6]/60 text-[12px] text-[#60A5FA] hover:bg-[#3B82F6]/10 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{customAddLabel}</span>
                </button>
              ) : (
                <div className="space-y-2 p-1.5">
                  <div className="text-[11.5px] font-medium text-slate-300">
                    Новый вариант (сохранится в списке навсегда)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={customLabel}
                      onChange={(e) => setCustomLabel(e.target.value)}
                      placeholder="Название (напр. HarmonyOS)"
                      className="h-8 px-2.5 rounded-lg bg-[#111622] border border-[#1E2638] focus:border-[#3B82F6] text-[12px] text-white placeholder-slate-500 focus:outline-none"
                    />
                    <input
                      value={customValue}
                      onChange={(e) => setCustomValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleSaveCustom()
                        }
                      }}
                      placeholder="Значение (напр. harmonyos)"
                      className="h-8 px-2.5 rounded-lg bg-[#111622] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12px] text-white placeholder-slate-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAddingCustom(false)}
                      className="h-7 px-2.5 rounded-md text-[11.5px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCustom}
                      disabled={!customLabel.trim() || !customValue.trim()}
                      className="h-7 px-3 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 text-[11.5px] font-medium text-white cursor-pointer"
                    >
                      Сохранить в список
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}
