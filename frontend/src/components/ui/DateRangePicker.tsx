import { useEffect, useMemo, useRef, useState } from 'react'
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

export interface DateRange {
  from: string
  to: string
  presetLabel?: string
}

interface DateRangePickerProps {
  value: DateRange
  onChange: (next: DateRange) => void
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

export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const [open, setOpen] = useState(false)
  const [draftFrom, setDraftFrom] = useState(value.from)
  const [draftTo, setDraftTo] = useState(value.to)
  const [pickingEnd, setPickingEnd] = useState(false)

  const initialDate = useMemo(() => {
    const p = new Date(value.to + 'T00:00:00')
    return Number.isNaN(p.getTime()) ? new Date() : p
  }, [value.to])

  const [viewYear, setViewYear] = useState(initialDate.getFullYear())
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth())
  const rootRef = useRef<HTMLDivElement>(null)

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

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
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

  const presets = useMemo(() => {
    const today = new Date()
    const yesterday = addDays(today, -1)
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1)
    const prevMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1)
    const prevMonthEnd = new Date(today.getFullYear(), today.getMonth(), 0)
    return [
      { label: 'Сегодня', from: toISO(today), to: toISO(today) },
      { label: 'Вчера', from: toISO(yesterday), to: toISO(yesterday) },
      { label: '7 дней', from: toISO(addDays(today, -6)), to: toISO(today) },
      { label: '30 дней', from: toISO(addDays(today, -29)), to: toISO(today) },
      { label: 'Этот месяц', from: toISO(startOfMonth), to: toISO(today) },
      { label: 'Прошлый мес.', from: toISO(prevMonthStart), to: toISO(prevMonthEnd) },
    ]
  }, [])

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

  const todayStr = toISO(new Date())
  const display =
    value.from === value.to ? formatRuShort(value.from) : `${formatRuShort(value.from)} — ${formatRuShort(value.to)}`

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`h-9 px-3 rounded-lg bg-[#111622] border text-[12.5px] flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
          open
            ? 'border-[#3B82F6] ring-2 ring-[#3B82F6]/15 text-white'
            : 'border-[#1E2638] hover:border-[#2C3752] text-slate-200'
        }`}
      >
        <Calendar className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
        <span className="font-mono text-[12px] tabular-nums leading-none">{display}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180 text-[#60A5FA]' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[304px] sm:w-[324px] z-50 bg-[#0D111A] border border-[#2C3752] rounded-2xl shadow-2xl p-3.5 space-y-3">
          {/* Quick Presets */}
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => {
              const active = draftFrom === p.from && draftTo === p.to
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    onChange({ from: p.from, to: p.to, presetLabel: p.label })
                    setOpen(false)
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3B82F6] text-white'
                      : 'bg-[#111622] border border-[#1E2638] text-slate-300 hover:border-[#3B82F6]/50 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              )
            })}
          </div>

          {/* Selected Range Banner (placed right under presets, full width) */}
          <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#111622] border border-[#1E2638] text-[12px]">
            <span className="text-slate-500">Выбрано:</span>
            <span className="font-mono text-[#93C5FD] tabular-nums font-medium">
              {formatRuShort(draftFrom)} — {formatRuShort(draftTo)}
            </span>
          </div>

          {/* Month Header */}
          <div className="flex items-center justify-between pt-1 border-t border-[#1E2638]">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#161C2C] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[13px] font-semibold text-white">
              {MONTHS_RU[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#161C2C] transition-colors cursor-pointer"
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
          <div className="grid grid-cols-7 gap-y-1 text-center text-[12px] font-mono tabular-nums">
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
                  className={`h-8 w-full flex items-center justify-center transition-colors cursor-pointer ${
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
              className="inline-flex items-center justify-center h-8 px-3 rounded-lg text-[12px] leading-none text-slate-400 hover:text-white cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => {
                onChange({ from: draftFrom, to: draftTo })
                setOpen(false)
              }}
              className="inline-flex items-center justify-center h-8 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-[12px] leading-none font-medium text-white cursor-pointer"
            >
              Применить
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
