import { Suspense, lazy, useEffect, useState } from 'react'
import { Sidebar } from './components/layout/Sidebar'
import { Topbar, type SystemAlertItem } from './components/layout/Topbar'
import { MobileBottomNav } from './components/layout/MobileBottomNav'
import { CommandSearchModal } from './components/CommandSearchModal'
import { CreateCampaignModal } from './components/CreateEntityModals'
import { ToastList, type ToastItem, type ToastType } from './components/ui/Toast'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'

const PublicShortenerPage = lazy(() =>
  import('./pages/PublicShortenerPage').then((m) => ({ default: m.PublicShortenerPage })),
)
const CampaignsPage = lazy(() =>
  import('./pages/CampaignsPage').then((m) => ({ default: m.CampaignsPage })),
)
const CampaignDetailPage = lazy(() =>
  import('./pages/CampaignDetailPage').then((m) => ({ default: m.CampaignDetailPage })),
)
const StreamEditorPage = lazy(() =>
  import('./pages/StreamEditorPage').then((m) => ({ default: m.StreamEditorPage })),
)
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
)
const LogsPage = lazy(() =>
  import('./pages/LogsPage').then((m) => ({ default: m.LogsPage })),
)
const LandingsPage = lazy(() =>
  import('./pages/CatalogPages').then((m) => ({ default: m.LandingsPage })),
)
const OffersPage = lazy(() =>
  import('./pages/CatalogPages').then((m) => ({ default: m.OffersPage })),
)
const NetworksPage = lazy(() =>
  import('./pages/CatalogPages').then((m) => ({ default: m.NetworksPage })),
)
const SourcesPage = lazy(() =>
  import('./pages/CatalogPages').then((m) => ({ default: m.SourcesPage })),
)
const DomainsPage = lazy(() =>
  import('./pages/CatalogPages').then((m) => ({ default: m.DomainsPage })),
)
const SettingsPage = lazy(() =>
  import('./pages/CatalogPages').then((m) => ({ default: m.SettingsPage })),
)

function PageFallback() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-14 rounded-xl bg-[#111622] border border-[#1E2638]" />
      <div className="h-64 rounded-xl bg-[#111622] border border-[#1E2638]" />
    </div>
  )
}
import { DEFAULT_DASHBOARD_PREFS, type DashboardPreferences } from './data/dashboardCatalog'
import { DEFAULT_FILTER_DICTIONARIES } from './data/filterDictionaries'
import { api, getAuthToken, setAuthToken } from './api/client'
import { ROUTE_STORAGE_KEY } from './hooks/useHashTab'
import { DateRangePicker, resolveStoredDateRange, setSystemTimeZone, type DateRange } from './components/ui/DateRangePicker'
import type { SelectOption } from './components/ui/CustomSelect'
import type { Campaign, NavSection, Stream } from './types/traxio'

const SECTION_TITLES: Record<NavSection, { title: string; subtitle: string }> = {
  dashboard: { title: 'Дашборд', subtitle: 'Главная / Сводка трафика и клоакинга' },
  campaigns: { title: 'Кампании', subtitle: 'Управление кампаниями, потоками и фильтрами' },
  landings: { title: 'Лендинги', subtitle: 'Локальные ZIP-лендинги и White Pages' },
  offers: { title: 'Офферы', subtitle: 'Офферы, выплаты и дневные капы' },
  networks: { title: 'Партнёрки', subtitle: 'Партнёрские сети и S2S Postback' },
  sources: { title: 'Источники', subtitle: 'Источники трафика и исходящие конверсии' },
  domains: { title: 'Домены', subtitle: 'Парковка доменов и Caddy Auto-SSL' },
  reports: { title: 'Отчёты', subtitle: 'Многоуровневая аналитика ClickHouse' },
  logs: { title: 'Логи кликов', subtitle: 'Инспектор трафика, клоакинга и постбэков' },
  settings: { title: 'Настройки', subtitle: 'Конфигурация движка, безопасность, 2FA и аудит' },
}

const PREFS_STORAGE_KEY = 'traxio_dashboard_prefs_v1'
const DICT_STORAGE_KEY = 'traxio_filter_dicts_v1'

const VALID_SECTIONS: NavSection[] = [
  'dashboard',
  'campaigns',
  'landings',
  'offers',
  'networks',
  'sources',
  'domains',
  'reports',
  'logs',
  'settings',
]

function parseHashRoute(): { section: NavSection; campaignId: string | null; streamId: string | null } {
  let rawHash = window.location.hash || ''
  if (!rawHash) {
    try {
      const saved = sessionStorage.getItem(ROUTE_STORAGE_KEY)
      if (saved && saved.startsWith('#/')) {
        rawHash = saved
        window.history.replaceState(null, '', window.location.pathname + window.location.search + saved)
      }
    } catch {
      // ignore
    }
  }
  const raw = rawHash.replace(/^#\/?/, '').trim()
  const pathOnly = raw.split('?')[0].trim()
  if (!pathOnly) return { section: 'dashboard', campaignId: null, streamId: null }
  const parts = pathOnly.split('/').filter(Boolean)
  const sec = VALID_SECTIONS.includes(parts[0] as NavSection) ? (parts[0] as NavSection) : 'dashboard'
  if (sec === 'campaigns' && parts[1]) {
    if (parts[2] === 'stream' && parts[3]) {
      return { section: 'campaigns', campaignId: parts[1], streamId: parts[3] }
    }
    return { section: 'campaigns', campaignId: parts[1], streamId: null }
  }
  return { section: sec, campaignId: null, streamId: null }
}

function buildHashRoute(section: NavSection, campaignId: string | null, streamId: string | null): string {
  if (section === 'campaigns' && campaignId) {
    if (streamId) return `#/campaigns/${campaignId}/stream/${streamId}`
    return `#/campaigns/${campaignId}`
  }
  return `#/${section}`
}

export function App() {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/'
  const [routeMode, setRouteMode] = useState<'loading' | 'admin' | 'shortener' | 'not_found'>('loading')
  const [backendOnline, setBackendOnline] = useState(true)
  const [authenticated, setAuthenticated] = useState<boolean>(() => Boolean(getAuthToken()))

  const initialRoute = parseHashRoute()
  const [activeSection, setActiveSection] = useState<NavSection>(initialRoute.section)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [dateRange, setDateRangeState] = useState<DateRange>(() => {
    try {
      const saved = localStorage.getItem('traxio_date_range_v1')
      if (saved) {
        return resolveStoredDateRange(JSON.parse(saved) as Partial<DateRange>)
      }
    } catch {
      // ignore
    }
    return resolveStoredDateRange(null)
  })

  const setDateRange = (next: DateRange) => {
    setDateRangeState(next)
    try {
      localStorage.setItem('traxio_date_range_v1', JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  // Sync system timezone from backend settings & re-resolve relative calendar presets ("Сегодня", "Вчера", etc.)
  useEffect(() => {
    const onTzChanged = (e: Event) => {
      const nextTz = (e as CustomEvent<string>).detail
      setDateRangeState((prev) => {
        if (prev.presetKey && prev.presetKey !== 'custom') {
          const resolved = resolveStoredDateRange(prev, nextTz)
          try {
            localStorage.setItem('traxio_date_range_v1', JSON.stringify(resolved))
          } catch {
            // ignore
          }
          return resolved
        }
        return prev
      })
    }
    window.addEventListener('traxio:tz-changed', onTzChanged)
    return () => window.removeEventListener('traxio:tz-changed', onTzChanged)
  }, [])

  // Quick drill-down from ClickDetailsModal (Sub ID 1 / Offer -> Reports, IP -> Logs)
  useEffect(() => {
    const onDrill = (e: Event) => {
      const d = (e as CustomEvent<{ target: 'reports' | 'logs'; field: string; value: string }>).detail
      if (!d?.target) return
      setSelectedCampaignId(null)
      setEditingStreamId(null)
      setActiveSection(d.target)
      window.location.hash = `#/${d.target}`
    }
    window.addEventListener('traxio:drilldown', onDrill)
    return () => window.removeEventListener('traxio:drilldown', onDrill)
  }, [])

  useEffect(() => {
    if (!authenticated || routeMode !== 'admin') return
    api
      .getSettings()
      .then((s) => {
        if (s.timezone) {
          setSystemTimeZone(s.timezone)
        }
      })
      .catch(() => {})
  }, [authenticated, routeMode])
  const [searchOpen, setSearchOpen] = useState(false)
  const [createCampOpen, setCreateCampOpen] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<{ latest?: string; available?: boolean }>({})
  const [domainWarnings, setDomainWarnings] = useState<string[]>([])

  const [dashboardPrefs, setDashboardPrefs] = useState<DashboardPreferences>(() => {
    try {
      const saved = localStorage.getItem(PREFS_STORAGE_KEY)
      return saved ? (JSON.parse(saved) as DashboardPreferences) : DEFAULT_DASHBOARD_PREFS
    } catch {
      return DEFAULT_DASHBOARD_PREFS
    }
  })

  const [dictionaries, setDictionaries] = useState<Record<string, SelectOption[]>>(() => {
    try {
      const saved = localStorage.getItem(DICT_STORAGE_KEY)
      return saved
        ? { ...DEFAULT_FILTER_DICTIONARIES, ...(JSON.parse(saved) as Record<string, SelectOption[]>) }
        : DEFAULT_FILTER_DICTIONARIES
    } catch {
      return DEFAULT_FILTER_DICTIONARIES
    }
  })

  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [domains, setDomains] = useState<string[]>([])
  const [sources, setSources] = useState<string[]>([])
  const [landings, setLandings] = useState<{ id: string; name: string }[]>([])
  const [offers, setOffers] = useState<{ id: string; name: string }[]>([])
  const [networks, setNetworks] = useState<{ id: string; name: string }[]>([])

  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(initialRoute.campaignId)
  const [editingStreamId, setEditingStreamId] = useState<string | null>(initialRoute.streamId)
  const [toasts, setToasts] = useState<ToastItem[]>([])

  useEffect(() => {
    if (!authenticated) return
    api
      .getUpdateStatus()
      .then((res) => {
        if (res?.updateAvailable && res.latestVersion) {
          setUpdateInfo({ available: true, latest: res.latestVersion })
        }
      })
      .catch(() => {})
    api
      .listDomains()
      .then((list) => {
        if (!Array.isArray(list)) return
        const bad = list
          .filter((d: any) => d.status === 'error' || d.status === 'warning')
          .map((d: any) => String(d.domain || d.name || ''))
          .filter(Boolean)
        setDomainWarnings(bad)
      })
      .catch(() => {})
  }, [authenticated, domains])

  // Keep URL hash in sync with navigation so F5 reload & Back/Forward preserve exact page/campaign/stream/tab
  useEffect(() => {
    if (routeMode !== 'admin') return
    const nextBase = buildHashRoute(activeSection, selectedCampaignId, editingStreamId)
    const curHash = window.location.hash || ''
    const qIdx = curHash.indexOf('?')
    const curBase = qIdx === -1 ? curHash : curHash.slice(0, qIdx)
    const curQuery = qIdx === -1 ? '' : curHash.slice(qIdx)
    // Preserve ?tab=... when staying on the same route; clear query when navigating to another section
    const nextHash = curBase === nextBase ? `${nextBase}${curQuery}` : nextBase
    try {
      sessionStorage.setItem(ROUTE_STORAGE_KEY, nextHash)
    } catch {
      // ignore
    }
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search + nextHash)
    }
  }, [routeMode, activeSection, selectedCampaignId, editingStreamId])

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute()
      setActiveSection(parsed.section)
      setSelectedCampaignId(parsed.campaignId)
      setEditingStreamId(parsed.streamId)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const showToast = (message: string, type: ToastType = 'success') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setToasts((prev) => [...prev.slice(-3), { id, type, message }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4200)
  }

  useEffect(() => {
    api.health().then(setBackendOnline)
    api.checkAdminPath(pathname).then((res) => {
      if (res.isAdminPath) {
        setRouteMode('admin')
      } else if (pathname === '/') {
        setRouteMode('shortener')
      } else {
        setRouteMode('not_found')
      }
    })
  }, [pathname])

  useEffect(() => {
    if (!authenticated || routeMode !== 'admin') return
    api
      .listCampaigns(dateRange.from, dateRange.to)
      .then((list) => {
        if (Array.isArray(list)) setCampaigns(list)
      })
      .catch(() => {})
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      api
        .listCampaigns(dateRange.from, dateRange.to)
        .then((list) => {
          if (Array.isArray(list)) setCampaigns(list)
        })
        .catch(() => {})
    }, 5000)
    return () => clearInterval(timer)
  }, [authenticated, routeMode, dateRange.from, dateRange.to])

  const syncAll = () => {
    if (!getAuthToken()) return
    api
      .listCampaigns(dateRange.from, dateRange.to)
      .then((list) => setCampaigns(Array.isArray(list) ? list : []))
      .catch((e) => {
        if (e instanceof Error && e.message === 'UNAUTHORIZED') setAuthenticated(false)
      })
    api
      .listDomains()
      .then((list) => setDomains(Array.isArray(list) ? list.map((d: any) => d.domain) : []))
      .catch(() => {})
    api
      .listSources()
      .then((list) => setSources(Array.isArray(list) ? list.map((s: any) => s.name) : []))
      .catch(() => {})
    api
      .listLandings()
      .then((list) => setLandings(Array.isArray(list) ? list.map((l: any) => ({ id: l.id, name: l.name })) : []))
      .catch(() => {})
    api
      .listOffers()
      .then((list) => setOffers(Array.isArray(list) ? list.map((o: any) => ({ id: o.id, name: o.name })) : []))
      .catch(() => {})
    api
      .listNetworks()
      .then((list) => setNetworks(Array.isArray(list) ? list.map((n: any) => ({ id: n.id, name: n.name })) : []))
      .catch(() => {})
    api
      .listDictionaries()
      .then((opts) => {
        if (!Array.isArray(opts) || opts.length === 0) return
        setDictionaries((prev) => {
          const next = { ...prev }
          for (const o of opts) {
            const cur = next[o.filterKey] ?? []
            if (!cur.some((x) => x.value === o.value)) {
              next[o.filterKey] = [...cur, { value: o.value, label: o.label, badge: 'Свой' }]
            }
          }
          return next
        })
      })
      .catch(() => {})
    api
      .listLiveDictionaries()
      .then((live) => {
        if (!live || typeof live !== 'object') return
        setDictionaries((prev) => {
          const next = { ...prev }
          for (const [key, vals] of Object.entries(live)) {
            if (!Array.isArray(vals) || vals.length === 0) continue
            const cur = next[key] ?? []
            const existingLower = new Set(cur.map((x) => x.value.toLowerCase()))
            const additions: SelectOption[] = []
            for (const v of vals) {
              const clean = String(v || '').trim()
              if (!clean || existingLower.has(clean.toLowerCase())) continue
              existingLower.add(clean.toLowerCase())
              additions.push({ value: clean, label: clean, badge: 'Трафик' })
            }
            if (additions.length > 0) {
              next[key] = [...cur, ...additions]
            }
          }
          return next
        })
      })
      .catch(() => {})
  }

  useEffect(() => {
    if (routeMode === 'admin' && authenticated) syncAll()
  }, [routeMode, authenticated])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (routeMode === 'loading') {
    return <div className="min-h-screen bg-[#070B14]" />
  }

  if (routeMode === 'shortener') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#070B14]" />}>
        <PublicShortenerPage is404={false} />
      </Suspense>
    )
  }

  if (routeMode === 'not_found') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#070B14]" />}>
        <PublicShortenerPage is404={true} />
      </Suspense>
    )
  }

  if (!authenticated) {
    return (
      <LoginPage
        backendOnline={backendOnline}
        onSuccess={() => setAuthenticated(true)}
        onEnterDemo={() => setAuthenticated(true)}
      />
    )
  }

  const handleSaveDashboardPrefs = (next: DashboardPreferences) => {
    setDashboardPrefs(next)
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
    api.savePreference('dashboard', next).catch(() => {})
    showToast('Настройки дашборда применены', 'success')
  }

  const handleAddDictionaryOption = (filterKey: string, option: SelectOption) => {
    setDictionaries((prev) => {
      const existing = prev[filterKey] ?? []
      if (existing.some((o) => o.value === option.value)) return prev
      const updated = { ...prev, [filterKey]: [...existing, option] }
      try {
        localStorage.setItem(DICT_STORAGE_KEY, JSON.stringify(updated))
      } catch {
        // ignore
      }
      return updated
    })
    api.addDictionaryOption(filterKey, option.label, option.value).catch(() => {})
    showToast(`«${option.label}» сохранено в словарь`, 'success')
  }

  const selectedCampaign = campaigns.find((c) => c.id === selectedCampaignId) ?? null
  const editingStream =
    selectedCampaign?.streams.find((s) => s.id === editingStreamId) ?? null

  const handleSelectSection = (section: NavSection) => {
    setActiveSection(section)
    setSelectedCampaignId(null)
    setEditingStreamId(null)
  }

  const handleOpenCampaign = (campaignId: string) => {
    setActiveSection('campaigns')
    setSelectedCampaignId(campaignId)
    setEditingStreamId(null)
  }

  const handleCreateCampaignSubmit = async (data: {
    name: string
    groupName: string
    alias: string
    domain: string
    source: string
    costValue: number
  }) => {
    try {
      const created = await api.createCampaign({ ...data, costModel: 'cpc' })
      setCampaigns((prev) => [created, ...prev])
      handleOpenCampaign(created.id)
      showToast(`Кампания «${created.name}» создана`, 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка создания кампании', 'error')
    }
  }

  const handleAddStream = async () => {
    if (!selectedCampaign) return
    const nextPos = selectedCampaign.streams.length + 1
    try {
      const created = await api.createStream(selectedCampaign.id, {
        position: nextPos,
        name: `Поток #${nextPos}`,
        type: 'regular',
        active: false,
        weight: 100,
        schemaType: 'landings_offers',
        actionType: 'redirect_302',
        landings: [],
        offers: [],
        filterRelation: 'AND',
        filters: [],
      })
      setCampaigns((prev) =>
        prev.map((c) =>
          c.id === selectedCampaign.id ? { ...c, streams: [...c.streams, created] } : c,
        ),
      )
      setEditingStreamId(created.id)
      showToast('Создан черновик потока (отключён) — включите его после настройки', 'info')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка создания потока', 'error')
    }
  }

  const handleSaveStream = async (updated: Stream) => {
    if (!selectedCampaign) return
    try {
      await api.updateStream(updated.id, updated)
      setCampaigns((prev) =>
        prev.map((c) =>
          c.id === selectedCampaign.id
            ? { ...c, streams: c.streams.map((s) => (s.id === updated.id ? updated : s)) }
            : c,
        ),
      )
      setEditingStreamId(null)
      showToast(`Поток «${updated.name}» сохранён`, 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения потока', 'error')
    }
  }

  const handleToggleStream = async (streamId: string) => {
    if (!selectedCampaign) return
    const target = selectedCampaign.streams.find((s) => s.id === streamId)
    if (!target) return
    try {
      await api.updateStream(streamId, { ...target, active: !target.active })
      setCampaigns((prev) =>
        prev.map((c) =>
          c.id === selectedCampaign.id
            ? {
                ...c,
                streams: c.streams.map((s) =>
                  s.id === streamId ? { ...s, active: !s.active } : s,
                ),
              }
            : c,
        ),
      )
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка переключения потока', 'error')
    }
  }

  const handleDeleteStream = async (streamId: string) => {
    if (!selectedCampaign) return
    try {
      await api.deleteStream(streamId)
      setCampaigns((prev) =>
        prev.map((c) =>
          c.id === selectedCampaign.id
            ? { ...c, streams: c.streams.filter((s) => s.id !== streamId) }
            : c,
        ),
      )
      showToast('Поток удалён', 'warning')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка удаления потока', 'error')
    }
  }

  const handleCloneStream = async (streamId: string) => {
    if (!selectedCampaign) return
    try {
      await api.cloneStream(streamId)
      syncAll()
      showToast('Поток клонирован', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка клонирования потока', 'error')
    }
  }

  const handleReorderStreams = async (streamIds: string[]) => {
    if (!selectedCampaign) return
    setCampaigns((prev) =>
      prev.map((c) => {
        if (c.id !== selectedCampaign.id) return c
        const map = new Map(c.streams.map((s) => [s.id, s]))
        const reordered = streamIds
          .map((id, idx) => {
            const st = map.get(id)
            return st ? { ...st, position: idx + 1 } : null
          })
          .filter(Boolean) as Stream[]
        return { ...c, streams: reordered }
      }),
    )
    try {
      await api.reorderStreams(selectedCampaign.id, streamIds)
      showToast('Порядок потоков обновлён', 'success')
    } catch {
      showToast('Не удалось сохранить порядок потоков', 'error')
    }
  }

  const handleLogout = () => {
    setAuthToken(null)
    setAuthenticated(false)
  }

  const systemAlerts: SystemAlertItem[] = []
  if (updateInfo.available && updateInfo.latest) {
    systemAlerts.push({
      id: 'update',
      level: 'info',
      title: `Доступно обновление ${updateInfo.latest}`,
      desc: 'Нажмите, чтобы открыть Настройки → Обновления',
      onClick: () => handleSelectSection('settings'),
    })
  }
  if (domainWarnings.length > 0) {
    systemAlerts.push({
      id: 'domains-warn',
      level: 'warn',
      title: `Проблема с доменами (${domainWarnings.length})`,
      desc: `${domainWarnings.slice(0, 2).join(', ')} — проверьте DNS / SSL`,
      onClick: () => handleSelectSection('domains'),
    })
  }
  systemAlerts.push({
    id: 'core-ok',
    level: 'ok',
    title: 'Production-сервисы онлайн',
    desc: `Кампаний: ${campaigns.length} · Доменов: ${domains.length} · GeoIP + ClickHouse активны`,
  })

  const meta = SECTION_TITLES[activeSection]

  return (
    <div className="min-h-screen bg-[#0A0D14] text-[#F1F5F9]">
      <Sidebar
        activeSection={activeSection}
        collapsed={sidebarCollapsed}
        onSelect={handleSelectSection}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
      />

      <div
        className={`flex flex-col min-h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-[232px]'
        }`}
      >
        <Topbar
          title={
            editingStream && selectedCampaign
              ? `${selectedCampaign.name} — Поток`
              : selectedCampaign
                ? selectedCampaign.name
                : meta.title
          }
          subtitle={
            editingStream
              ? 'Настройка схемы и динамических фильтров'
              : selectedCampaign
                ? `Домен: ${selectedCampaign.domain} · Источник: ${selectedCampaign.source}`
                : meta.subtitle
          }
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
          onOpenSearch={() => setSearchOpen(true)}
          onCreateCampaign={() => setCreateCampOpen(true)}
          onGoHome={() => handleSelectSection('dashboard')}
          onBack={
            editingStream
              ? () => setEditingStreamId(null)
              : selectedCampaign
                ? () => setSelectedCampaignId(null)
                : undefined
          }
          onLogout={handleLogout}
          alerts={systemAlerts}
        />

        {/* Mobile Date Selector bar on stats pages (Dashboard already has its own inline picker) */}
        {!editingStream &&
          activeSection !== 'dashboard' &&
          activeSection !== 'domains' &&
          activeSection !== 'settings' && (
            <div className="md:hidden px-3.5 pt-3 pb-0.5 flex items-center justify-between gap-2">
              <span className="text-[11.5px] text-slate-500 font-medium">Период:</span>
              <DateRangePicker value={dateRange} onChange={setDateRange} />
            </div>
          )}

        <main className="flex-1 px-3.5 py-4 sm:p-6 pb-[calc(var(--bottom-nav-h)+16px)] lg:pb-8 max-w-[1600px] w-full mx-auto">
          <Suspense fallback={<PageFallback />}>
          {activeSection === 'dashboard' && (
            <DashboardPage
              campaigns={campaigns}
              dateRange={dateRange}
              onDateRangeChange={setDateRange}
              preferences={dashboardPrefs}
              onPreferencesChange={handleSaveDashboardPrefs}
              onOpenCampaign={handleOpenCampaign}
              onOpenLogs={() => handleSelectSection('logs')}
            />
          )}

          {activeSection === 'campaigns' && !selectedCampaign && (
            <CampaignsPage
              campaigns={campaigns}
              onOpenCampaign={handleOpenCampaign}
              onCreateCampaign={() => setCreateCampOpen(true)}
              onRefresh={syncAll}
              onNotify={showToast}
            />
          )}

          {activeSection === 'campaigns' && selectedCampaign && !editingStream && (
            <CampaignDetailPage
              campaign={selectedCampaign}
              domains={domains}
              sources={sources}
              onBack={() => setSelectedCampaignId(null)}
              onUpdateCampaign={async (patch) => {
                try {
                  const res = await api.updateCampaign(selectedCampaign.id, patch)
                  setCampaigns((prev) =>
                    prev.map((c) =>
                      c.id === selectedCampaign.id
                        ? { ...c, ...patch, alias: res.alias || patch.alias, status: patch.status as Campaign['status'] }
                        : c,
                    ),
                  )
                  showToast('Настройки кампании сохранены', 'success')
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Ошибка сохранения', 'error')
                }
              }}
              onDeleteCampaign={async () => {
                await api.deleteCampaign(selectedCampaign.id).catch(() => {})
                setCampaigns((prev) => prev.filter((c) => c.id !== selectedCampaign.id))
                setSelectedCampaignId(null)
                showToast('Кампания удалена', 'warning')
              }}
              onEditStream={(id) => setEditingStreamId(id)}
              onAddStream={handleAddStream}
              onToggleStream={handleToggleStream}
              onDeleteStream={handleDeleteStream}
              onCloneStream={handleCloneStream}
              onReorderStreams={handleReorderStreams}
              onRefresh={syncAll}
              onOpenReports={() => handleSelectSection('reports')}
            />
          )}

          {activeSection === 'campaigns' && selectedCampaign && editingStream && (
            <StreamEditorPage
              campaign={selectedCampaign}
              stream={editingStream}
              dictionaries={dictionaries}
              availableLandings={landings}
              availableOffers={offers}
              onAddDictionaryOption={handleAddDictionaryOption}
              onCancel={() => setEditingStreamId(null)}
              onSave={handleSaveStream}
            />
          )}

          {activeSection === 'landings' && <LandingsPage dateRange={dateRange} onNotify={showToast} onDataChanged={syncAll} />}
          {activeSection === 'offers' && <OffersPage dateRange={dateRange} onNotify={showToast} onDataChanged={syncAll} />}
          {activeSection === 'networks' && <NetworksPage dateRange={dateRange} onNotify={showToast} onDataChanged={syncAll} />}
          {activeSection === 'sources' && <SourcesPage dateRange={dateRange} onNotify={showToast} onDataChanged={syncAll} />}
          {activeSection === 'domains' && <DomainsPage onNotify={showToast} onDataChanged={syncAll} />}
          {activeSection === 'reports' && (
            <ReportsPage
              dateRange={dateRange}
              onDateRangeChange={setDateRange}
              dictionaries={dictionaries}
              campaigns={campaigns}
              offers={offers}
              landings={landings}
              sources={sources}
              domains={domains}
            />
          )}
          {activeSection === 'logs' && (
            <LogsPage
              dateRange={dateRange}
              onDateRangeChange={setDateRange}
              dictionaries={dictionaries}
              campaigns={campaigns}
              offers={offers}
              landings={landings}
              sources={sources}
              domains={domains}
              onNotify={showToast}
            />
          )}
          {activeSection === 'settings' && <SettingsPage onNotify={showToast} />}
          </Suspense>
        </main>
      </div>

      <MobileBottomNav activeSection={activeSection} onSelect={handleSelectSection} />

      <CommandSearchModal
        open={searchOpen}
        campaigns={campaigns}
        domains={domains}
        landings={landings}
        offers={offers}
        networks={networks}
        sources={sources}
        onClose={() => setSearchOpen(false)}
        onSelectCampaign={handleOpenCampaign}
        onNavigate={handleSelectSection}
      />

      <CreateCampaignModal
        open={createCampOpen}
        domains={domains}
        sources={sources}
        onClose={() => setCreateCampOpen(false)}
        onSubmit={handleCreateCampaignSubmit}
      />

      <ToastList
        items={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  )
}

export default App
