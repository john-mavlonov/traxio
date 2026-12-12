import { useState } from 'react'
import {
  LayoutDashboard,
  Megaphone,
  BarChart3,
  ListTree,
  LayoutGrid,
  FileCode2,
  Gift,
  Handshake,
  Share2,
  Globe,
  Settings,
  X,
} from 'lucide-react'
import type { NavSection } from '../../types/traxio'

interface MobileBottomNavProps {
  activeSection: NavSection
  onSelect: (section: NavSection) => void
}

const PRIMARY_TABS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Дашборд', icon: LayoutDashboard },
  { id: 'campaigns', label: 'Кампании', icon: Megaphone },
  { id: 'reports', label: 'Отчёты', icon: BarChart3 },
  { id: 'logs', label: 'Логи', icon: ListTree },
]

const MORE_ITEMS: { id: NavSection; label: string; desc: string; icon: typeof FileCode2 }[] = [
  { id: 'landings', label: 'Лендинги', desc: 'ZIP и White Pages', icon: FileCode2 },
  { id: 'offers', label: 'Офферы', desc: 'Выплаты и капы', icon: Gift },
  { id: 'networks', label: 'Партнёрки', desc: 'S2S Postback', icon: Handshake },
  { id: 'sources', label: 'Источники', desc: 'FB, Google, Native', icon: Share2 },
  { id: 'domains', label: 'Домены', desc: 'Caddy Auto-SSL', icon: Globe },
  { id: 'settings', label: 'Настройки', desc: 'GeoIP и система', icon: Settings },
]

export function MobileBottomNav({ activeSection, onSelect }: MobileBottomNavProps) {
  const [moreOpen, setMoreOpen] = useState(false)
  const isMoreActive = MORE_ITEMS.some((i) => i.id === activeSection)

  const handleSelect = (id: NavSection) => {
    onSelect(id)
    setMoreOpen(false)
  }

  return (
    <>
      {/* Bottom Sheet Backdrop */}
      <div
        onClick={() => setMoreOpen(false)}
        className={`lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs transition-opacity duration-250 ${
          moreOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Smooth Slide-Up Bottom Sheet ("Ещё") */}
      <div
        className={`lg:hidden fixed inset-x-0 bottom-[68px] z-40 px-3 pb-2 transition-all duration-300 ease-out ${
          moreOpen
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-8 opacity-0 pointer-events-none'
        }`}
      >
        <div className="bg-[#111622]/98 backdrop-blur-xl border border-[#2C3752] rounded-2xl shadow-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-semibold text-white">Все разделы</span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#0A0D14] border border-[#1E2638] text-[10.5px] font-mono text-[#10B981]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                1.8 мс
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMoreOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {MORE_ITEMS.map((item) => {
              const Icon = item.icon
              const active = activeSection === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all active:scale-[0.98] cursor-pointer ${
                    active
                      ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-white'
                      : 'bg-[#0D121D] border-[#1E2638] text-slate-300 hover:border-[#2C3752]'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#3B82F6] text-white' : 'bg-[#161C2C] text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold truncate">{item.label}</div>
                    <div className="text-[10.5px] text-slate-500 truncate">{item.desc}</div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Bottom Navigation Bar */}
      <nav
        aria-label="Мобильная навигация"
        className="lg:hidden fixed inset-x-0 bottom-0 z-50 bg-[#0D111A]/92 backdrop-blur-xl border-t border-[#1E2638] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-5 gap-1 max-w-lg mx-auto">
          {PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon
            const active = activeSection === tab.id && !moreOpen
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelect(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all duration-200 active:scale-95 cursor-pointer ${
                  active ? 'text-[#60A5FA]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-10 h-7 rounded-full transition-all duration-200 ${
                    active
                      ? 'bg-[#3B82F6]/18 shadow-[0_0_16px_rgba(59,130,246,0.28)] scale-105'
                      : 'bg-transparent'
                  }`}
                >
                  <Icon className={`w-[18px] h-[18px] ${active ? 'text-[#3B82F6]' : ''}`} />
                </span>
                <span className={`text-[10.5px] leading-none ${active ? 'font-semibold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            )
          })}

          {/* More Button */}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all duration-200 active:scale-95 cursor-pointer ${
              moreOpen || isMoreActive ? 'text-[#60A5FA]' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span
              className={`flex items-center justify-center w-10 h-7 rounded-full transition-all duration-200 ${
                moreOpen || isMoreActive
                  ? 'bg-[#3B82F6]/18 shadow-[0_0_16px_rgba(59,130,246,0.28)] scale-105'
                  : 'bg-transparent'
              }`}
            >
              <LayoutGrid
                className={`w-[18px] h-[18px] transition-transform duration-200 ${
                  moreOpen ? 'rotate-45 text-[#3B82F6]' : isMoreActive ? 'text-[#3B82F6]' : ''
                }`}
              />
            </span>
            <span className="text-[10.5px] leading-none font-medium">Ещё</span>
          </button>
        </div>
      </nav>
    </>
  )
}
