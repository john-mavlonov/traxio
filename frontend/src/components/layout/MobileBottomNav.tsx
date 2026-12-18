import { useEffect, useRef, useState } from 'react'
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
import { lockBodyScroll } from '../../utils/scrollLock'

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
  const navRef = useRef<HTMLElement>(null)
  const isMoreActive = MORE_ITEMS.some((i) => i.id === activeSection)

  // Keep --bottom-nav-h CSS variable synced to actual rendered nav height (including iOS safe-area)
  useEffect(() => {
    const el = navRef.current
    if (!el) return
    const syncHeight = () => {
      const h = el.getBoundingClientRect().height
      if (h > 0) {
        document.documentElement.style.setProperty('--bottom-nav-h', `${Math.ceil(h)}px`)
      }
    }
    syncHeight()
    const ro = new ResizeObserver(syncHeight)
    ro.observe(el)
    window.addEventListener('resize', syncHeight)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', syncHeight)
    }
  }, [])

  // Lock body scroll & handle Escape / desktop resize while "Ещё" sheet is open
  useEffect(() => {
    if (!moreOpen) return
    const unlock = lockBodyScroll()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false)
    }
    const onResize = () => {
      if (window.innerWidth >= 1024) setMoreOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onResize)
    return () => {
      unlock()
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onResize)
    }
  }, [moreOpen])

  const handleSelect = (id: NavSection) => {
    onSelect(id)
    setMoreOpen(false)
  }

  return (
    <>
      {/* Bottom Sheet Backdrop */}
      <div
        onClick={() => setMoreOpen(false)}
        aria-hidden="true"
        className={`lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs transition-opacity duration-200 ${
          moreOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Smooth Slide-Up Bottom Sheet ("Ещё") bound to actual --bottom-nav-h */}
      <div
        role="dialog"
        aria-modal={moreOpen ? 'true' : undefined}
        aria-label="Все разделы"
        aria-hidden={!moreOpen}
        className={`lg:hidden fixed inset-x-0 bottom-[var(--bottom-nav-h)] z-40 px-3 pb-2 transition-all duration-250 ease-out ${
          moreOpen
            ? 'translate-y-0 opacity-100 pointer-events-auto visible'
            : 'translate-y-6 opacity-0 pointer-events-none invisible'
        }`}
      >
        <div className="bg-[#111622]/98 backdrop-blur-xl border border-[#2C3752] rounded-2xl shadow-2xl max-h-[calc(100dvh-var(--bottom-nav-h)-16px)] flex flex-col overflow-hidden overscroll-contain">
          <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5 border-b border-[#1E2638] shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-semibold text-white">Все разделы</span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#0A0D14] border border-[#1E2638] text-[10.5px] font-medium text-[#10B981]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                Онлайн
              </span>
            </div>
            <button
              type="button"
              tabIndex={moreOpen ? 0 : -1}
              aria-label="Закрыть меню разделов"
              onClick={() => setMoreOpen(false)}
              className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3.5 overflow-y-auto overscroll-contain min-h-0">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {MORE_ITEMS.map((item) => {
                const Icon = item.icon
                const active = activeSection === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    tabIndex={moreOpen ? 0 : -1}
                    onClick={() => handleSelect(item.id)}
                    className={`flex items-center gap-2.5 p-3 min-h-[56px] rounded-xl border text-left transition-all active:scale-[0.98] cursor-pointer ${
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
      </div>

      {/* Bottom Navigation Bar */}
      <nav
        ref={navRef}
        aria-label="Мобильная навигация"
        className="lg:hidden fixed inset-x-0 bottom-0 z-50 bg-[#0D111A]/94 backdrop-blur-xl border-t border-[#1E2638] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-5 gap-1 max-w-lg mx-auto">
          {PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon
            const active = activeSection === tab.id && !moreOpen
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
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
            aria-expanded={moreOpen}
            aria-label="Показать остальные разделы"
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
