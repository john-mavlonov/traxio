import { useEffect, useMemo, useState } from 'react'
import {
  Search,
  Megaphone,
  Globe,
  BarChart3,
  ListTree,
  FileCode2,
  Gift,
  Handshake,
  Share2,
  Settings,
  X,
  ArrowUpRight,
  CornerDownLeft,
} from 'lucide-react'
import type { Campaign, NavSection } from '../types/traxio'

interface CommandSearchModalProps {
  open: boolean
  campaigns: Campaign[]
  domains: string[]
  landings: { id: string; name: string }[]
  offers: { id: string; name: string }[]
  networks: { id: string; name: string }[]
  sources: string[]
  onClose: () => void
  onSelectCampaign: (campaignId: string) => void
  onNavigate: (section: NavSection) => void
}

interface PaletteItem {
  id: string
  group: string
  label: string
  sublabel: string
  icon: React.ReactNode
  onSelect: () => void
}

export function CommandSearchModal({
  open,
  campaigns,
  domains,
  landings,
  offers,
  networks,
  sources,
  onClose,
  onSelectCampaign,
  onNavigate,
}: CommandSearchModalProps) {
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)

  const go = (sec: NavSection) => {
    onNavigate(sec)
    onClose()
  }

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase()
    const match = (s: string) => !q || s.toLowerCase().includes(q)
    const out: PaletteItem[] = []

    for (const c of campaigns) {
      if (match(c.name) || match(c.domain) || match(c.source) || match(c.alias)) {
        out.push({
          id: `camp-${c.id}`,
          group: 'Кампании',
          label: c.name,
          sublabel: `${c.domain}/${c.alias}`,
          icon: <Megaphone className="w-4 h-4 text-[#3B82F6] shrink-0" />,
          onSelect: () => {
            onSelectCampaign(c.id)
            onClose()
          },
        })
      }
    }

    for (const o of offers) {
      if (match(o.name)) {
        out.push({
          id: `offer-${o.id}`,
          group: 'Офферы',
          label: o.name,
          sublabel: 'Офферы',
          icon: <Gift className="w-4 h-4 text-[#F59E0B] shrink-0" />,
          onSelect: () => go('offers'),
        })
      }
    }

    for (const l of landings) {
      if (match(l.name)) {
        out.push({
          id: `land-${l.id}`,
          group: 'Лендинги',
          label: l.name,
          sublabel: 'Лендинги',
          icon: <FileCode2 className="w-4 h-4 text-[#60A5FA] shrink-0" />,
          onSelect: () => go('landings'),
        })
      }
    }

    for (const d of domains) {
      if (match(d)) {
        out.push({
          id: `dom-${d}`,
          group: 'Домены',
          label: d,
          sublabel: 'Домены',
          icon: <Globe className="w-4 h-4 text-[#10B981] shrink-0" />,
          onSelect: () => go('domains'),
        })
      }
    }

    for (const n of networks) {
      if (match(n.name)) {
        out.push({
          id: `net-${n.id}`,
          group: 'Партнёрки',
          label: n.name,
          sublabel: 'Партнёрки',
          icon: <Handshake className="w-4 h-4 text-[#A78BFA] shrink-0" />,
          onSelect: () => go('networks'),
        })
      }
    }

    for (const s of sources) {
      if (match(s)) {
        out.push({
          id: `src-${s}`,
          group: 'Источники',
          label: s,
          sublabel: 'Источники',
          icon: <Share2 className="w-4 h-4 text-[#38BDF8] shrink-0" />,
          onSelect: () => go('sources'),
        })
      }
    }

    if (query.trim().length >= 2) {
      const raw = query.trim()
      out.push({
        id: 'quick-logs-search',
        group: 'Быстрый переход по трафику',
        label: `Найти «${raw}» в Логах кликов`,
        sublabel: 'IP / Click ID / Sub ID 1–5',
        icon: <ListTree className="w-4 h-4 text-[#10B981] shrink-0" />,
        onSelect: () => {
          window.dispatchEvent(new CustomEvent('traxio:drilldown', { detail: { target: 'logs', query: raw } }))
          onClose()
        },
      })
      out.push({
        id: 'quick-report-sub1',
        group: 'Быстрый переход по трафику',
        label: `Отчёт по Sub ID 1 = «${raw}»`,
        sublabel: 'Открыть в Конструкторе отчётов',
        icon: <ArrowUpRight className="w-4 h-4 text-[#60A5FA] shrink-0" />,
        onSelect: () => {
          window.dispatchEvent(
            new CustomEvent('traxio:drilldown', {
              detail: { target: 'reports', field: 'Sub ID 1', value: raw },
            }),
          )
          onClose()
        },
      })
    }

    return out
  }, [query, campaigns, offers, landings, domains, networks, sources])

  useEffect(() => {
    setActiveIdx(0)
  }, [query, open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIdx((i) => (items.length > 0 ? (i + 1) % items.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIdx((i) => (items.length > 0 ? (i - 1 + items.length) % items.length : 0))
      } else if (e.key === 'Enter' && items.length > 0) {
        e.preventDefault()
        items[Math.min(activeIdx, items.length - 1)]?.onSelect()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, items, activeIdx, onClose])

  if (!open) return null

  const grouped: { group: string; entries: { item: PaletteItem; globalIdx: number }[] }[] = []
  items.forEach((item, globalIdx) => {
    let bucket = grouped.find((g) => g.group === item.group)
    if (!bucket) {
      bucket = { group: item.group, entries: [] }
      grouped.push(bucket)
    }
    bucket.entries.push({ item, globalIdx })
  })

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] sm:pt-[10vh] bg-black/70 backdrop-blur-xs px-3 sm:px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#111622] border border-[#2C3752] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 h-12 border-b border-[#1E2638]">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск кампаний, офферов, доменов, Click ID, IP или Sub ID..."
            className="flex-1 bg-transparent text-[13.5px] text-white placeholder-slate-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[11px] text-slate-500 hover:text-slate-300 px-1.5 py-0.5 rounded bg-[#161C2C] cursor-pointer"
            >
              Очистить
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-500 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto p-2.5 space-y-3">
          {grouped.map((g) => (
            <div key={g.group}>
              <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                {g.group} ({g.entries.length})
              </div>
              {g.entries.map(({ item, globalIdx }) => {
                const isActive = globalIdx === activeIdx
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIdx(globalIdx)}
                    onClick={item.onSelect}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#3B82F6]/15 border border-[#3B82F6]/40 text-white'
                        : 'border border-transparent hover:bg-[#1A2234] text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 text-[13px] min-w-0">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="text-[11.5px] font-mono text-slate-500 shrink-0 truncate max-w-[45%]">
                      {item.sublabel}
                    </span>
                  </button>
                )
              })}
            </div>
          ))}

          {items.length === 0 && (
            <div className="py-6 text-center text-[13px] text-slate-500">
              По запросу «{query}» ничего не найдено
            </div>
          )}

          <div className="pt-2 border-t border-[#1E2638]">
            <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
              Разделы
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 px-1">
              {[
                { id: 'dashboard', label: 'Дашборд', icon: BarChart3 },
                { id: 'reports', label: 'Отчёты', icon: BarChart3 },
                { id: 'logs', label: 'Логи', icon: ListTree },
                { id: 'settings', label: 'Настройки', icon: Settings },
              ].map((s) => {
                const Icon = s.icon
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => go(s.id as NavSection)}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#0D121D] hover:bg-[#1A2234] border border-[#1E2638] text-[12px] text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 text-[#60A5FA]" />
                    <span>{s.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-2 border-t border-[#1E2638] bg-[#0D111A] text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-[#161C2C] border border-[#2C3752] text-[10px] font-mono text-slate-300">↑↓</kbd>
              выбор
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#161C2C] border border-[#2C3752] text-[10px] font-mono text-slate-300">
                <CornerDownLeft className="w-2.5 h-2.5" />
              </kbd>
              открыть
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-[#161C2C] border border-[#2C3752] text-[10px] font-mono text-slate-300">Esc</kbd>
              закрыть
            </span>
          </div>
          <span className="font-mono text-slate-600">TRAXIO Ctrl+K</span>
        </div>
      </div>
    </div>
  )
}
