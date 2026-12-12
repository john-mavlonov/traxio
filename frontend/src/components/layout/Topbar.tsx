import { useEffect, useRef, useState } from 'react'
import { Search, Plus, Bell, LogOut, ShieldCheck } from 'lucide-react'
import { DateRangePicker, type DateRange } from '../ui/DateRangePicker'
import { TraxioLogo } from '../ui/TraxioLogo'

interface TopbarProps {
  title: string
  subtitle?: string
  dateRange: DateRange
  onDateRangeChange: (next: DateRange) => void
  onOpenSearch: () => void
  onCreateCampaign: () => void
  onGoHome: () => void
  onLogout: () => void
}

export function Topbar({
  title,
  subtitle,
  dateRange,
  onDateRangeChange,
  onOpenSearch,
  onCreateCampaign,
  onGoHome,
  onLogout,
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
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-3 h-14 px-3.5 sm:px-6 bg-[#0A0D14]/92 backdrop-blur-md border-b border-[#1E2638]">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onGoHome}
          className="lg:hidden flex items-center justify-center shrink-0 cursor-pointer"
        >
          <TraxioLogo collapsed size="sm" />
        </button>

        <div className="flex flex-col min-w-0">
          <h1 className="text-[14.5px] sm:text-[15px] font-semibold text-white truncate leading-tight">
            {title}
          </h1>
          {subtitle && (
            <span className="hidden sm:block text-[11.5px] text-slate-500 truncate leading-tight mt-0.5">
              {subtitle}
            </span>
          )}
        </div>
      </div>

      <div ref={rightRef} className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenSearch}
          title="Поиск (Ctrl+K)"
          className="flex items-center justify-center md:justify-between w-9 md:w-52 h-9 md:px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-[12.5px] text-slate-400 transition-colors cursor-pointer"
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
          onClick={onCreateCampaign}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-3 sm:px-3.5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[12.5px] font-medium leading-none shadow-[0_0_14px_rgba(59,130,246,0.28)] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline leading-none">Кампания</span>
        </button>

        {/* Notifications Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v)
              setProfileOpen(false)
            }}
            title="Системные уведомления"
            className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[#10B981]" />
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-72 bg-[#0D111A] border border-[#2C3752] rounded-xl shadow-2xl p-3 space-y-2 z-50">
              <div className="text-[12px] font-semibold text-white pb-1.5 border-b border-[#1E2638]">
                Статус системы
              </div>
              <div className="flex items-start gap-2 text-[12px] text-slate-300">
                <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-white">GeoLite2 City + ASN</div>
                  <div className="text-[11px] text-slate-500">Загружены в RAM, определение IP активно</div>
                </div>
              </div>
              <div className="flex items-start gap-2 text-[12px] text-slate-300">
                <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-white">ClickHouse + Redis + Postgres</div>
                  <div className="text-[11px] text-slate-500">Все сервисы Production онлайн</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Profile Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((v) => !v)
              setNotifOpen(false)
            }}
            title="Профиль администратора"
            className="flex items-center justify-center w-9 h-9 rounded-full bg-gradient-to-br from-[#1E293B] to-[#334155] border border-[#2C3752] hover:border-[#3B82F6] text-[12px] font-semibold text-slate-200 cursor-pointer transition-colors"
          >
            AD
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-48 bg-[#0D111A] border border-[#2C3752] rounded-xl shadow-2xl p-1.5 z-50">
              <div className="px-3 py-2 border-b border-[#1E2638]">
                <div className="text-[12.5px] font-semibold text-white">admin</div>
                <div className="text-[11px] text-slate-500">Администратор TRAXIO</div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2 px-3 py-2 mt-1 rounded-lg text-[12.5px] text-[#FDA4AF] hover:bg-[#F43F5E]/12 transition-colors cursor-pointer"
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
