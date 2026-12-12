import { useEffect, useState } from 'react'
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (open) onClose()
      } else if (e.key === 'Escape' && open) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const q = query.trim().toLowerCase()
  const match = (s: string) => !q || s.toLowerCase().includes(q)

  const matchedCampaigns = campaigns.filter(
    (c) => match(c.name) || match(c.domain) || match(c.source) || match(c.alias),
  )
  const matchedDomains = domains.filter(match)
  const matchedLandings = landings.filter((l) => match(l.name))
  const matchedOffers = offers.filter((o) => match(o.name))
  const matchedNetworks = networks.filter((n) => match(n.name))
  const matchedSources = sources.filter(match)

  const totalMatches =
    matchedCampaigns.length +
    matchedDomains.length +
    matchedLandings.length +
    matchedOffers.length +
    matchedNetworks.length +
    matchedSources.length

  const go = (sec: NavSection) => {
    onNavigate(sec)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] bg-black/70 backdrop-blur-xs px-3 sm:px-4"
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
            placeholder="Поиск кампаний, доменов, лендингов, офферов, партнёрок, источников..."
            className="flex-1 bg-transparent text-[13.5px] text-white placeholder-slate-500 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="p-1 rounded text-slate-500 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-2.5 space-y-3">
          {matchedCampaigns.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Кампании ({matchedCampaigns.length})
              </div>
              {matchedCampaigns.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    onSelectCampaign(c.id)
                    onClose()
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#1A2234] text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-[13px] text-slate-200">
                    <Megaphone className="w-4 h-4 text-[#3B82F6]" />
                    <span>{c.name}</span>
                  </span>
                  <span className="text-[11.5px] font-mono text-slate-500">{c.domain}/t/{c.alias}</span>
                </button>
              ))}
            </div>
          )}

          {matchedDomains.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Домены ({matchedDomains.length})
              </div>
              {matchedDomains.map((d) => (
                <button
                  key={d}
                  onClick={() => go('domains')}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#1A2234] text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-[13px] font-mono text-slate-200">
                    <Globe className="w-4 h-4 text-[#10B981]" />
                    <span>{d}</span>
                  </span>
                  <span className="text-[11px] text-slate-500">Домены</span>
                </button>
              ))}
            </div>
          )}

          {matchedLandings.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Лендинги ({matchedLandings.length})
              </div>
              {matchedLandings.map((l) => (
                <button
                  key={l.id}
                  onClick={() => go('landings')}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#1A2234] text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-[13px] text-slate-200">
                    <FileCode2 className="w-4 h-4 text-[#60A5FA]" />
                    <span>{l.name}</span>
                  </span>
                  <span className="text-[11px] text-slate-500">Лендинги</span>
                </button>
              ))}
            </div>
          )}

          {matchedOffers.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Офферы ({matchedOffers.length})
              </div>
              {matchedOffers.map((o) => (
                <button
                  key={o.id}
                  onClick={() => go('offers')}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#1A2234] text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-[13px] text-slate-200">
                    <Gift className="w-4 h-4 text-[#F59E0B]" />
                    <span>{o.name}</span>
                  </span>
                  <span className="text-[11px] text-slate-500">Офферы</span>
                </button>
              ))}
            </div>
          )}

          {matchedNetworks.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Партнёрки ({matchedNetworks.length})
              </div>
              {matchedNetworks.map((n) => (
                <button
                  key={n.id}
                  onClick={() => go('networks')}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#1A2234] text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-[13px] text-slate-200">
                    <Handshake className="w-4 h-4 text-[#A78BFA]" />
                    <span>{n.name}</span>
                  </span>
                  <span className="text-[11px] text-slate-500">Партнёрки</span>
                </button>
              ))}
            </div>
          )}

          {matchedSources.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Источники ({matchedSources.length})
              </div>
              {matchedSources.map((s) => (
                <button
                  key={s}
                  onClick={() => go('sources')}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#1A2234] text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-[13px] text-slate-200">
                    <Share2 className="w-4 h-4 text-[#38BDF8]" />
                    <span>{s}</span>
                  </span>
                  <span className="text-[11px] text-slate-500">Источники</span>
                </button>
              ))}
            </div>
          )}

          {q && totalMatches === 0 && (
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
                { id: 'reports' as NavSection, label: 'Отчёты', icon: BarChart3 },
                { id: 'logs' as NavSection, label: 'Логи', icon: ListTree },
                { id: 'domains' as NavSection, label: 'Домены', icon: Globe },
                { id: 'settings' as NavSection, label: 'Настройки', icon: Settings },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.id}
                    onClick={() => go(item.id)}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#0D111A] border border-[#1E2638] hover:border-[#3B82F6]/50 text-[12px] text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 text-slate-400" />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
