import {
  LayoutDashboard,
  Megaphone,
  FileCode2,
  Gift,
  Handshake,
  Share2,
  Globe,
  BarChart3,
  ListTree,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import type { NavSection } from '../../types/traxio'
import { TraxioLogo } from '../ui/TraxioLogo'

interface SidebarProps {
  activeSection: NavSection
  collapsed: boolean
  onSelect: (section: NavSection) => void
  onToggleCollapse: () => void
}

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Дашборд', icon: LayoutDashboard },
  { id: 'campaigns', label: 'Кампании', icon: Megaphone },
  { id: 'landings', label: 'Лендинги', icon: FileCode2 },
  { id: 'offers', label: 'Офферы', icon: Gift },
  { id: 'networks', label: 'Партнёрки', icon: Handshake },
  { id: 'sources', label: 'Источники', icon: Share2 },
  { id: 'domains', label: 'Домены', icon: Globe },
  { id: 'reports', label: 'Отчёты', icon: BarChart3 },
  { id: 'logs', label: 'Логи кликов', icon: ListTree },
]

export function Sidebar({ activeSection, collapsed, onSelect, onToggleCollapse }: SidebarProps) {
  return (
    <aside
      className={`hidden lg:flex fixed inset-y-0 left-0 z-30 flex-col bg-[#0D111A] border-r border-[#1E2638] transition-all duration-200 ${
        collapsed ? 'w-[68px]' : 'w-[232px]'
      }`}
    >
      {/* Logo */}
      <div className="flex items-center justify-between h-14 px-4 border-b border-[#1E2638]">
        <button
          onClick={() => onSelect('dashboard')}
          className="flex items-center text-left group cursor-pointer"
        >
          <TraxioLogo collapsed={collapsed} size="md" />
        </button>
        {!collapsed && (
          <button
            onClick={onToggleCollapse}
            title="Свернуть меню"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-200 hover:bg-[#161C2C] transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Main Nav */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = activeSection === item.id
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              title={collapsed ? item.label : undefined}
              className={`relative w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13.5px] font-medium transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#3B82F6]/12 text-[#60A5FA]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[#151B2B]'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              {isActive && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#3B82F6]" />
              )}
              <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-[#3B82F6]' : 'text-slate-400'}`} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          )
        })}
      </nav>

      {/* Bottom Settings & Engine Status */}
      <div className="p-2.5 border-t border-[#1E2638] space-y-1.5">
        {collapsed && (
          <button
            onClick={onToggleCollapse}
            title="Развернуть меню"
            className="w-full flex items-center justify-center py-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#151B2B] transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="w-[18px] h-[18px]" />
          </button>
        )}

        <button
          onClick={() => onSelect('settings')}
          title={collapsed ? 'Настройки' : undefined}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13.5px] font-medium transition-colors cursor-pointer ${
            activeSection === 'settings'
              ? 'bg-[#3B82F6]/12 text-[#60A5FA]'
              : 'text-slate-400 hover:text-slate-100 hover:bg-[#151B2B]'
          } ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <Settings className="w-[18px] h-[18px] shrink-0" />
          {!collapsed && <span>Настройки</span>}
        </button>

        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0A0D14] border border-[#1E2638] ${
            collapsed ? 'justify-center px-0' : ''
          }`}
          title="Go Redirect Engine + ClickHouse Online"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10B981]" />
          </span>
          {!collapsed && (
            <span className="text-[12px] font-mono text-slate-400 tabular-nums">
              Движок: <span className="text-[#10B981] font-medium">1.8 мс</span>
            </span>
          )}
        </div>
      </div>
    </aside>
  )
}
