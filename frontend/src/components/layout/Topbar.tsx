import { useEffect, useRef, useState } from 'react'
import {
  Search,
  Plus,
  Bell,
  LogOut,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  ArrowLeft,
} from 'lucide-react'
import { DateRangePicker, type DateRange } from '../ui/DateRangePicker'
import { TraxioLogo } from '../ui/TraxioLogo'

export interface SystemAlertItem {
  id: string
  level: 'ok' | 'warn' | 'info'
  title: string
  desc: string
  onClick?: () => void
}

interface TopbarProps {
  title: string
  subtitle?: string
  dateRange: DateRange
  onDateRangeChange: (next: DateRange) => void
  onOpenSearch: () => void
  onCreateCampaign: () => void
  onGoHome: () => void
  onBack?: () => void
  onLogout: () => void
  alerts?: SystemAlertItem[]
}

export function Topbar({
  title,
  subtitle,
  dateRange,
  onDateRangeChange,
  onOpenSearch,
  onCreateCampaign,
  onGoHome,
  onBack,
  onLogout,
  alerts = [],
}: TopbarProps) {
  const [notifOpen, setNotifOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const rightRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (rightRef.current && !rightRef.current.contains(e.target as Node)) {
        setNotifOpen(false)
        setProfileOpen(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false)
        setProfileOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onEsc)
    }
  }, [])

  const hasWarn = alerts.some((a) => a.level === 'warn')
  const hasInfo = alerts.some((a) => a.level === 'info')
  const dotColor = hasWarn ? 'bg-[#F59E0B]' : hasInfo ? 'bg-[#3B82F6]' : 'bg-[#10B981]'

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-2 sm:gap-3 h-14 px-3 sm:px-6 bg-[#0A0D14]/92 backdrop-blur-md border-b border-[#1E2638]">
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Назад"
            title="Назад"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-slate-300 hover:text-white shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Перейти на главную"
            className="lg:hidden flex items-center justify-center shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
          >
            <TraxioLogo collapsed size="sm" />
          </button>
        )}

        <div className="flex flex-col min-w-0">
          <h1
            title={title}
            className="text-[14px] sm:text-[15px] font-semibold text-white truncate leading-tight"
          >
            {title}
          </h1>
          {subtitle && (
            <span
              title={subtitle}
              className="hidden sm:block text-[11.5px] text-slate-500 truncate leading-tight mt-0.5"
            >
              {subtitle}
            </span>
          )}
        </div>
      </div>

      <div ref={rightRef} className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Глобальный поиск"
          title="Поиск (Ctrl+K)"
          className="flex items-center justify-center md:justify-between w-9 md:w-48 lg:w-52 h-9 md:px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-[12.5px] text-slate-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden md:inline">Поиск...</span>
          </span>
          <kbd className="hidden md:inline px-1.5 py-0.5 text-[10px] font-mono text-slate-500 bg-[#0A0D14] border border-[#1E2638] rounded">
            Ctrl+K
          </kbd>
        </button>

        <div className="hidden md:block">
          <DateRangePicker value={dateRange} onChange={onDateRangeChange} />
        </div>

        <button
          type="button"
          onClick={onCreateCampaign}
          aria-label="Создать кампанию"
          title="Создать кампанию"
          className="inline-flex items-center justify-center gap-1.5 w-9 sm:w-auto h-9 sm:px-3.5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[12.5px] font-medium leading-none shadow-[0_0_14px_rgba(59,130,246,0.28)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline leading-none">Кампания</span>
        </button>

        {/* Notifications Popover — viewport-clamped on mobile (never overflows left on 320px) */}
        <div className="relative">
          <button
            type="button"
            aria-label="Системные уведомления"
            aria-expanded={notifOpen}
            onClick={() => {
              setNotifOpen((v) => !v)
              setProfileOpen(false)
            }}
            title="Системные уведомления"
            className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-slate-400 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            <span className={`absolute top-2 right-2 w-1.5 h-1.5 rounded-full ${dotColor}`} />
          </button>

          {notifOpen && (
            <div className="fixed inset-x-3 top-16 sm:inset-x-auto sm:absolute sm:right-0 sm:top-auto sm:mt-2 sm:w-80 max-h-[70dvh] overflow-y-auto overscroll-contain bg-[#0D111A] border border-[#2C3752] rounded-xl shadow-2xl p-3 space-y-2 z-50">
              <div className="flex items-center justify-between text-[12px] font-semibold text-white pb-1.5 border-b border-[#1E2638]">
                <span>Статус системы</span>
                <span className="text-[10.5px] font-normal text-slate-500">Live</span>
              </div>
              {alerts.length === 0 ? (
                <div className="flex items-start gap-2.5 p-1.5 text-[12px] text-slate-300">
                  <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-medium text-white">Все сервисы работают штатно</div>
                    <div className="text-[11px] text-slate-500">GeoIP, ClickHouse, Redis и Postgres активны</div>
                  </div>
                </div>
              ) : (
                alerts.map((item) => {
                  const Icon =
                    item.level === 'warn'
                      ? AlertTriangle
                      : item.level === 'info'
                        ? Sparkles
                        : ShieldCheck
                  const iconColor =
                    item.level === 'warn'
                      ? 'text-[#F59E0B]'
                      : item.level === 'info'
                        ? 'text-[#60A5FA]'
                        : 'text-[#10B981]'
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!item.onClick}
                      onClick={() => {
                        if (item.onClick) {
                          setNotifOpen(false)
                          item.onClick()
                        }
                      }}
                      className={`w-full flex items-start gap-2.5 p-2 rounded-lg text-left text-[12px] transition-colors ${
                        item.onClick
                          ? 'hover:bg-[#161C2C] cursor-pointer'
                          : 'cursor-default'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${iconColor} shrink-0 mt-0.5`} />
                      <div className="min-w-0">
                        <div className="font-medium text-white leading-snug">{item.title}</div>
                        <div className="text-[11px] text-slate-400 leading-snug mt-0.5">{item.desc}</div>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          )}
        </div>

        {/* Profile Menu */}
        <div className="relative">
          <button
            type="button"
            aria-label="Меню профиля"
            aria-expanded={profileOpen}
            onClick={() => {
              setProfileOpen((v) => !v)
              setNotifOpen(false)
            }}
            title="Профиль администратора"
            className="flex items-center justify-center w-9 h-9 rounded-full bg-gradient-to-br from-[#1E293B] to-[#334155] border border-[#2C3752] hover:border-[#3B82F6] text-[12px] font-semibold text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer transition-colors"
          >
            AD
          </button>

          {profileOpen && (
            <div className="fixed right-3 top-16 sm:absolute sm:right-0 sm:top-auto sm:mt-2 w-52 max-w-[calc(100vw-24px)] bg-[#0D111A] border border-[#2C3752] rounded-xl shadow-2xl p-1.5 z-50">
              <div className="px-3 py-2 border-b border-[#1E2638]">
                <div className="text-[12.5px] font-semibold text-white">admin</div>
                <div className="text-[11px] text-slate-500">Администратор TRAXIO</div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2 px-3 py-2.5 sm:py-2 mt-1 rounded-lg text-[12.5px] text-[#FDA4AF] hover:bg-[#F43F5E]/12 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Выйти</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
