import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { lockBodyScroll } from '../../utils/scrollLock'

export type DatePresetKey =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'this_month'
  | 'prev_month'
  | 'custom'

export interface DateRange {
  from: string
  to: string
  presetLabel?: string
  presetKey?: DatePresetKey
}

const SYSTEM_TZ_STORAGE_KEY = 'traxio_system_tz'
const SYSTEM_TZ_EVENT = 'traxio:tz-changed'

export function getSystemTimeZone(): string {
  try {
    return localStorage.getItem(SYSTEM_TZ_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function setSystemTimeZone(tz: string): void {
  const clean = (tz || '').trim()
  if (!clean) return
  try {
    const prev = localStorage.getItem(SYSTEM_TZ_STORAGE_KEY)
    localStorage.setItem(SYSTEM_TZ_STORAGE_KEY, clean)
    if (prev !== clean && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SYSTEM_TZ_EVENT, { detail: clean }))
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Returns a local-midnight Date representing "today" in the configured system timezone
 * (supports UTC+3, UTC+0, UTC-5, UTC, and IANA zones like Europe/Moscow).
 */
export function getTodayInSystemTimezone(tz?: string): Date {
  const raw = (tz ?? getSystemTimeZone()).trim()
  const now = new Date()
  if (!raw) return now
  const m = raw.match(/^(?:UTC|GMT)?\s*([+-])(\d{1,2})(?::?(\d{2}))?$/i)
  if (m) {
    const sign = m[1] === '-' ? -1 : 1
    const hours = parseInt(m[2], 10)
    const mins = m[3] ? parseInt(m[3], 10) : 0
    const shifted = new Date(now.getTime() + sign * (hours * 60 + mins) * 60_000)
    return new Date(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate())
  }
  if (/^(?:UTC|GMT)$/i.test(raw)) {
    return new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  }
  try {
    const iso = new Intl.DateTimeFormat('en-CA', {
      timeZone: raw,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
    const [y, mo, d] = iso.split('-').map(Number)
    if (y && mo && d) return new Date(y, mo - 1, d)
  } catch {
    // fallback to local time
  }
  return now
}

export function buildDatePreset(
  key: Exclude<DatePresetKey, 'custom'>,
  now: Date = getTodayInSystemTimezone(),
): DateRange {
  const today = new Date(now)
  const yesterday = addDays(today, -1)
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1)
  const prevMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  const prevMonthEnd = new Date(today.getFullYear(), today.getMonth(), 0)
  switch (key) {
    case 'today':
      return { from: toISO(today), to: toISO(today), presetLabel: 'Сегодня', presetKey: 'today' }
    case 'yesterday':
      return { from: toISO(yesterday), to: toISO(yesterday), presetLabel: 'Вчера', presetKey: 'yesterday' }
    case '7d':
      return { from: toISO(addDays(today, -6)), to: toISO(today), presetLabel: '7 дней', presetKey: '7d' }
    case '30d':
      return { from: toISO(addDays(today, -29)), to: toISO(today), presetLabel: '30 дней', presetKey: '30d' }
    case 'this_month':
      return { from: toISO(startOfMonth), to: toISO(today), presetLabel: 'Этот месяц', presetKey: 'this_month' }
    case 'prev_month':
      return { from: toISO(prevMonthStart), to: toISO(prevMonthEnd), presetLabel: 'Прошлый мес.', presetKey: 'prev_month' }
  }
}

/**
 * Re-computes relative presets ("Сегодня", "7 дней", etc.) against the current day
 * on reload so users always land on fresh "Сегодня" stats even days later,
 * while preserving exact dates when a custom day/range was chosen.
 */
export function resolveStoredDateRange(saved: Partial<DateRange> | null, tz?: string): DateRange {
  const today = getTodayInSystemTimezone(tz)
  if (!saved) return buildDatePreset('today', today)
  if (saved.presetKey && saved.presetKey !== 'custom') {
    return buildDatePreset(saved.presetKey, today)
  }
  // Legacy stored label compatibility
  if (!saved.presetKey && saved.presetLabel) {
    const legacyMap: Record<string, Exclude<DatePresetKey, 'custom'>> = {
      Сегодня: 'today',
      Вчера: 'yesterday',
      '7 дней': '7d',
      '30 дней': '30d',
      'Этот месяц': 'this_month',
      'Прошлый мес.': 'prev_month',
    }
    const mapped = legacyMap[saved.presetLabel]
    if (mapped) return buildDatePreset(mapped, today)
  }
  if (saved.from && saved.to) {
    return { from: saved.from, to: saved.to, presetKey: 'custom' }
  }
  return buildDatePreset('today', today)
}

interface DateRangePickerProps {
  value: DateRange
  onChange: (next: DateRange) => void
  className?: string
  fullWidth?: boolean
}

const MONTHS_RU = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
]
const WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base)
  d.setDate(d.getDate() + days)
  return d
}

function formatRuShort(iso: string): string {
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}.${m}.${y}`
}

export function DateRangePicker({ value, onChange, className = '', fullWidth = false }: DateRangePickerProps) {
  const [open, setOpen] = useState(false)
  const [systemTz, setSystemTz] = useState<string>(() => getSystemTimeZone())
  const [draftFrom, setDraftFrom] = useState(value.from)
  const [draftTo, setDraftTo] = useState(value.to)
  const [pickingEnd, setPickingEnd] = useState(false)

  useEffect(() => {
    const onTz = (e: Event) => {
      const next = (e as CustomEvent<string>).detail
      setSystemTz(next || getSystemTimeZone())
    }
    window.addEventListener(SYSTEM_TZ_EVENT, onTz)
    return () => window.removeEventListener(SYSTEM_TZ_EVENT, onTz)
  }, [])
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  )
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties | null>(null)

  const initialDate = useMemo(() => {
    const p = new Date(value.to + 'T00:00:00')
    return Number.isNaN(p.getTime()) ? new Date() : p
  }, [value.to])

  const [viewYear, setViewYear] = useState(initialDate.getFullYear())
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth())
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setDraftFrom(value.from)
      setDraftTo(value.to)
      setPickingEnd(false)
      const p = new Date(value.to + 'T00:00:00')
      if (!Number.isNaN(p.getTime())) {
        setViewYear(p.getFullYear())
        setViewMonth(p.getMonth())
      }
    }
  }, [open, value.from, value.to])

  // Lock body scroll on mobile bottom sheet
  useEffect(() => {
    if (!open || !isMobile) return
    return lockBodyScroll()
  }, [open, isMobile])

  // Viewport-aware positioning on desktop + responsive mobile switch
  useLayoutEffect(() => {
    if (!open) {
      setPopoverStyle(null)
      return
    }
    const update = () => {
      const vv = window.visualViewport
      const vpW = vv ? vv.width : window.innerWidth
      const vpH = vv ? vv.height : window.innerHeight
      const mobile = vpW < 640
      setIsMobile(mobile)
      if (mobile) {
        setPopoverStyle(null)
        return
      }
      const el = triggerRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const margin = 8
      const width = Math.min(324, Math.max(260, vpW - margin * 2))

      // Prefer right-aligning to trigger if it fits, otherwise left-align, always clamped inside viewport
      let left = rect.right - width
      if (left < margin) {
        left = rect.left
      }
      left = Math.max(margin, Math.min(left, vpW - width - margin))

      const spaceBelow = vpH - rect.bottom - margin
      const spaceAbove = rect.top - margin
      const estimatedHeight = 430
      const openUp = spaceBelow < Math.min(estimatedHeight, 340) && spaceAbove > spaceBelow

      if (openUp) {
        const maxHeight = Math.max(220, Math.min(520, spaceAbove - 6))
        setPopoverStyle({
          position: 'fixed',
          left,
          bottom: window.innerHeight - rect.top + 8,
          width,
          maxHeight,
          zIndex: 9999,
        })
      } else {
        const maxHeight = Math.max(220, Math.min(520, spaceBelow - 6))
        setPopoverStyle({
          position: 'fixed',
          left,
          top: rect.bottom + 8,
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
  }, [open])

  // Close on outside click & Escape
  useEffect(() => {
    if (!open) return
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target)) return
      if (panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocMouseDown)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown)
      document.removeEventListener('keydown', onEsc)
    }
  }, [open])

  const presets = useMemo(() => {
    const today = getTodayInSystemTimezone(systemTz)
    return [
      { key: 'today' as const, ...buildDatePreset('today', today) },
      { key: 'yesterday' as const, ...buildDatePreset('yesterday', today) },
      { key: '7d' as const, ...buildDatePreset('7d', today) },
      { key: '30d' as const, ...buildDatePreset('30d', today) },
      { key: 'this_month' as const, ...buildDatePreset('this_month', today) },
      { key: 'prev_month' as const, ...buildDatePreset('prev_month', today) },
    ]
  }, [systemTz, open])

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1)
    const lastDay = new Date(viewYear, viewMonth + 1, 0)
    const startOffset = (firstDay.getDay() + 6) % 7 // Monday = 0
    const cells: { iso: string; day: number; inMonth: boolean }[] = []

    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(viewYear, viewMonth, -i)
      cells.push({ iso: toISO(d), day: d.getDate(), inMonth: false })
    }
    for (let d = 1; d <= lastDay.getDate(); d++) {
      const cur = new Date(viewYear, viewMonth, d)
      cells.push({ iso: toISO(cur), day: d, inMonth: true })
    }
    while (cells.length % 7 !== 0) {
      const nextIdx = cells.length - (startOffset + lastDay.getDate()) + 1
      const d = new Date(viewYear, viewMonth + 1, nextIdx)
      cells.push({ iso: toISO(d), day: d.getDate(), inMonth: false })
    }
    return cells
  }, [viewYear, viewMonth])

  const handleDayClick = (iso: string) => {
    if (!pickingEnd) {
      setDraftFrom(iso)
      setDraftTo(iso)
      setPickingEnd(true)
    } else {
      if (iso < draftFrom) {
        setDraftTo(draftFrom)
        setDraftFrom(iso)
      } else {
        setDraftTo(iso)
      }
      setPickingEnd(false)
    }
  }

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1)
      setViewMonth(11)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1)
      setViewMonth(0)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const todayStr = toISO(getTodayInSystemTimezone(systemTz))
  const display =
    value.from === value.to ? formatRuShort(value.from) : `${formatRuShort(value.from)} — ${formatRuShort(value.to)}`

  const calendarBody = (
    <div className="space-y-3">
      {/* Quick Presets */}
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => {
          const active = draftFrom === p.from && draftTo === p.to
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => {
                onChange({ from: p.from, to: p.to, presetLabel: p.presetLabel, presetKey: p.key })
                setOpen(false)
              }}
              className={`px-2.5 py-1.5 sm:py-1 rounded-lg text-[12px] sm:text-[11.5px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#3B82F6] text-white'
                  : 'bg-[#111622] border border-[#1E2638] text-slate-300 hover:border-[#3B82F6]/50 hover:text-white'
              }`}
            >
              {p.presetLabel}
            </button>
          )
        })}
      </div>

      {/* Selected Range Banner */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#111622] border border-[#1E2638] text-[12px]">
        <span className="text-slate-500 shrink-0">Выбрано:</span>
        <span className="font-mono text-[#93C5FD] tabular-nums font-medium truncate">
          {formatRuShort(draftFrom)} — {formatRuShort(draftTo)}
        </span>
      </div>

      {/* Month Header */}
      <div className="flex items-center justify-between pt-1 border-t border-[#1E2638]">
        <button
          type="button"
          onClick={prevMonth}
          aria-label="Предыдущий месяц"
          className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#161C2C] transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-[13px] font-semibold text-white">
          {MONTHS_RU[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          onClick={nextMonth}
          aria-label="Следующий месяц"
          className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#161C2C] transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 text-center text-[11px] font-medium text-slate-500">
        {WEEKDAYS_RU.map((wd) => (
          <div key={wd} className="py-1">
            {wd}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-y-1 text-center text-[12.5px] sm:text-[12px] font-mono tabular-nums">
        {calendarDays.map((cell) => {
          const isStart = cell.iso === draftFrom
          const isEnd = cell.iso === draftTo
          const inRange = cell.iso > draftFrom && cell.iso < draftTo
          const isToday = cell.iso === todayStr

          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => handleDayClick(cell.iso)}
              className={`h-10 sm:h-8 w-full flex items-center justify-center transition-colors cursor-pointer ${
                isStart || isEnd
                  ? 'bg-[#3B82F6] text-white font-semibold rounded-lg shadow-[0_0_10px_rgba(59,130,246,0.35)]'
                  : inRange
                    ? 'bg-[#3B82F6]/20 text-[#93C5FD]'
                    : cell.inMonth
                      ? 'text-slate-200 hover:bg-[#161C2C] rounded-lg'
                      : 'text-slate-600 hover:bg-[#161C2C]/60 rounded-lg'
              } ${isToday && !isStart && !isEnd ? 'ring-1 ring-[#3B82F6]/60 rounded-lg' : ''}`}
            >
              {cell.day}
            </button>
          )
        })}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-[#1E2638]">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex items-center justify-center h-10 sm:h-8 px-3.5 sm:px-3 rounded-lg text-[13px] sm:text-[12px] leading-none text-slate-400 hover:text-white cursor-pointer"
        >
          Отмена
        </button>
        <button
          type="button"
          onClick={() => {
            onChange({ from: draftFrom, to: draftTo, presetKey: 'custom' })
            setOpen(false)
          }}
          className="inline-flex items-center justify-center h-10 sm:h-8 px-5 sm:px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-[13px] sm:text-[12px] leading-none font-medium text-white cursor-pointer"
        >
          Применить
        </button>
      </div>
    </div>
  )

  return (
    <div className={`relative ${fullWidth ? 'w-full' : ''} ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Выбрать период дат"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`${fullWidth ? 'w-full justify-between' : ''} h-9 px-3 rounded-lg bg-[#111622] border text-[12.5px] flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
          open
            ? 'border-[#3B82F6] ring-2 ring-[#3B82F6]/15 text-white'
            : 'border-[#1E2638] hover:border-[#2C3752] text-slate-200'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Calendar className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
          <span className="font-mono text-[12px] tabular-nums leading-none truncate">{display}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180 text-[#60A5FA]' : ''}`}
        />
      </button>

      {open &&
        createPortal(
          isMobile ? (
            <div
              className="fixed inset-0 z-[9999] flex flex-col justify-end bg-black/65 backdrop-blur-xs"
              onClick={() => setOpen(false)}
              role="dialog"
              aria-modal="true"
              aria-label="Выбор периода дат"
            >
              <div
                ref={panelRef}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-h-[88dvh] flex flex-col bg-[#0D111A] border-t border-[#2C3752] rounded-t-2xl shadow-2xl overscroll-contain"
              >
                <div className="flex items-center justify-between px-4 pt-3 pb-2.5 border-b border-[#1E2638] shrink-0">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#60A5FA]" />
                    <span className="text-[14px] font-semibold text-white">Выбор периода</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Закрыть календарь"
                    onClick={() => setOpen(false)}
                    className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain min-h-0">
                  {calendarBody}
                </div>
              </div>
            </div>
          ) : (
            popoverStyle && (
              <div
                ref={panelRef}
                style={popoverStyle}
                role="dialog"
                aria-label="Выбор периода дат"
                className="bg-[#0D111A] border border-[#2C3752] rounded-2xl shadow-2xl p-3.5 overflow-y-auto overscroll-contain"
              >
                {calendarBody}
              </div>
            )
          ),
          document.body,
        )}
    </div>
  )
}
