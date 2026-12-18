import { useEffect, useState } from 'react'
import { X, Search, Check, RotateCcw, GripVertical, ArrowUp, ArrowDown } from 'lucide-react'
import { isFinePointer } from '../../utils/scrollLock'

export interface ColumnDef {
  id: string
  label: string
  align?: 'left' | 'right' | 'center'
}

interface ColumnsSelectorModalProps {
  open: boolean
  title?: string
  allColumns: ColumnDef[]
  selectedIds: string[]
  defaultIds: string[]
  onClose: () => void
  onApply: (nextIds: string[]) => void
}

export function ColumnsSelectorModal({
  open,
  title = 'Выбор колонок',
  allColumns,
  selectedIds,
  defaultIds,
  onClose,
  onApply,
}: ColumnsSelectorModalProps) {
  const [query, setQuery] = useState('')
  const [orderedIds, setOrderedIds] = useState<string[]>([])
  const [checkedSet, setCheckedSet] = useState<Set<string>>(new Set())
  const [dragId, setDragId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const validSelected = selectedIds.filter((id) => allColumns.some((c) => c.id === id))
    const remaining = allColumns.map((c) => c.id).filter((id) => !validSelected.includes(id))
    setOrderedIds([...validSelected, ...remaining])
    setCheckedSet(new Set(validSelected))
    setQuery('')
  }, [open, selectedIds, allColumns])

  if (!open) return null

  const colMap = new Map(allColumns.map((c) => [c.id, c]))
  const q = query.trim().toLowerCase()
  const visibleIds = orderedIds.filter((id) => {
    const col = colMap.get(id)
    if (!col) return false
    return !q || col.label.toLowerCase().includes(q) || col.id.toLowerCase().includes(q)
  })

  const allSelected = orderedIds.length > 0 && checkedSet.size === orderedIds.length

  const toggleAll = () => {
    if (allSelected) {
      setCheckedSet(new Set())
    } else {
      setCheckedSet(new Set(orderedIds))
    }
  }

  const toggleOne = (id: string) => {
    setCheckedSet((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const move = (id: string, dir: -1 | 1) => {
    setOrderedIds((prev) => {
      const idx = prev.indexOf(id)
      const target = idx + dir
      if (idx < 0 || target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      ;[copy[idx], copy[target]] = [copy[target], copy[idx]]
      return copy
    })
  }

  const reorderByDrop = (fromId: string, toId: string) => {
    if (!fromId || !toId || fromId === toId) return
    setOrderedIds((prev) => {
      const copy = [...prev]
      const fromIdx = copy.indexOf(fromId)
      const toIdx = copy.indexOf(toId)
      if (fromIdx === -1 || toIdx === -1) return prev
      const [moved] = copy.splice(fromIdx, 1)
      copy.splice(toIdx, 0, moved)
      return copy
    })
  }

  const restoreDefault = () => {
    const remaining = allColumns.map((c) => c.id).filter((id) => !defaultIds.includes(id))
    setOrderedIds([...defaultIds, ...remaining])
    setCheckedSet(new Set(defaultIds))
  }

  const handleApply = () => {
    const finalIds = orderedIds.filter((id) => checkedSet.has(id))
    onApply(finalIds.length > 0 ? finalIds : defaultIds)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-[9000] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4 overscroll-contain"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] sm:max-h-[88dvh] flex flex-col bg-[#111622] border-t sm:border border-[#2C3752] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#1E2638] shrink-0">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-white truncate">{title}</h2>
            <p className="text-[11.5px] text-slate-400">
              Выбрано колонок: {checkedSet.size} из {allColumns.length}
            </p>
          </div>
          <button
            type="button"
            aria-label="Закрыть выбор колонок"
            onClick={onClose}
            className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Select All */}
        <div className="px-4 sm:px-5 pt-3.5 pb-2.5 border-b border-[#1E2638] space-y-2.5 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              autoFocus={isFinePointer()}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск колонки..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-[13px] text-white placeholder-slate-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={toggleAll}
            className="flex items-center gap-2.5 px-2 py-1 rounded-lg hover:bg-[#161C2C] text-[13px] font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <span
              className={`w-4 h-4 rounded flex items-center justify-center border ${
                allSelected
                  ? 'bg-[#3B82F6] border-[#3B82F6] text-white'
                  : 'border-[#2C3752] bg-[#0A0D14]'
              }`}
            >
              {allSelected && <Check className="w-3 h-3" />}
            </span>
            <span>Выбрать все</span>
          </button>
        </div>

        {/* Columns List */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-2 space-y-0.5">
          {visibleIds.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-slate-500">Колонки не найдены</div>
          ) : (
            visibleIds.map((id, idx) => {
              const col = colMap.get(id)!
              const checked = checkedSet.has(id)
              const isDragging = dragId === id
              const isDragOver = dragOverId === id && dragId !== id
              return (
                <div
                  key={id}
                  draggable
                  onDragStart={(e) => {
                    setDragId(id)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', id)
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (dragId && dragId !== id) setDragOverId(id)
                  }}
                  onDragLeave={() => {
                    if (dragOverId === id) setDragOverId(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const fromId = dragId || e.dataTransfer.getData('text/plain')
                    reorderByDrop(fromId, id)
                    setDragId(null)
                    setDragOverId(null)
                  }}
                  onDragEnd={() => {
                    setDragId(null)
                    setDragOverId(null)
                  }}
                  onClick={() => toggleOne(id)}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-all cursor-pointer select-none ${
                    isDragging ? 'opacity-45' : ''
                  } ${
                    isDragOver
                      ? 'bg-[#3B82F6]/20 ring-1 ring-[#3B82F6]'
                      : checked
                        ? 'bg-[#3B82F6]/8 hover:bg-[#3B82F6]/14'
                        : 'hover:bg-[#161C2C]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GripVertical className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 shrink-0 cursor-grab active:cursor-grabbing" />
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                        checked
                          ? 'bg-[#3B82F6] border-[#3B82F6] text-white'
                          : 'border-[#2C3752] bg-[#0A0D14]'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span
                      className={`text-[13px] truncate ${
                        checked ? 'text-white font-medium' : 'text-slate-300'
                      }`}
                    >
                      {col.label}
                    </span>
                  </div>

                  {!q && (
                    <div
                      className="flex items-center gap-1 opacity-90 sm:opacity-60 sm:group-hover:opacity-100 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => move(id, -1)}
                        aria-label={`Поднять колонку ${col.label} выше`}
                        title="Поднять выше"
                        className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] disabled:opacity-25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
                      >
                        <ArrowUp className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === visibleIds.length - 1}
                        onClick={() => move(id, 1)}
                        aria-label={`Опустить колонку ${col.label} ниже`}
                        title="Опустить ниже"
                        className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] disabled:opacity-25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
                      >
                        <ArrowDown className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[#1E2638] bg-[#0D111A] shrink-0">
          <button
            type="button"
            onClick={restoreDefault}
            className="inline-flex items-center gap-1.5 text-[12.5px] text-[#60A5FA] hover:text-[#93C5FD] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить по умолчанию</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-[13px] text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium shadow-[0_0_14px_rgba(59,130,246,0.28)] transition-colors cursor-pointer"
            >
              Применить
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function useTableColumns(storageKey: string, defaultIds: string[]) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) return parsed as string[]
      }
    } catch {
      // ignore
    }
    return defaultIds
  })

  const saveColumns = (next: string[]) => {
    setSelectedIds(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  return [selectedIds, saveColumns] as const
}
