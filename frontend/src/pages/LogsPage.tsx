import { useEffect, useState } from 'react'
import { ShieldCheck, ShieldAlert, Search, Radio, RefreshCw, Settings2, Trash2, Pencil, Filter, Plus } from 'lucide-react'
import { api, getAuthToken } from '../api/client'
import type { Campaign, ClickLogEntry } from '../types/traxio'
import { getTodayInSystemTimezone, type DateRange } from '../components/ui/DateRangePicker'
import { ClickDetailsModal } from '../components/ClickDetailsModal'
import { ConfirmDeleteModal } from '../components/ui/ConfirmDeleteModal'
import { DialogShell } from '../components/ui/DialogShell'
import { CustomSelect, type SelectOption } from '../components/ui/CustomSelect'
import { HybridCombobox } from '../components/ui/HybridCombobox'
import {
  BrowserIcon,
  ConnectionIcon,
  CountryBadge,
  DeviceIcon,
  OSIcon,
  XRWIcon,
  DestinationBadge,
} from '../components/ui/MetaIcons'
import { Tooltip } from '../components/ui/Tooltip'
import {
  ColumnsSelectorModal,
  useTableColumns,
  type ColumnDef,
} from '../components/ui/ColumnsSelectorModal'
import { CopyableText } from '../components/ui/CopyableText'
import { TruncatedCell, TableHeaderLabel } from '../components/ui/TruncatedCell'
import { ColumnResizeHandle, useColumnWidths } from '../hooks/useColumnWidths'
import { RECENT_CLICKS_COLUMNS_OPTIONS } from '../data/dashboardCatalog'
import { useHashTab } from '../hooks/useHashTab'
import { formatLanguageName } from '../utils/languageNames'

const fmt = (v?: string) => (!v || v === '__unknown__' ? 'Неизвестный' : v)
const LOG_TABS = ['clicks', 'conversions', 'postbacks'] as const

const CONV_STATUS_OPTIONS = [
  { value: 'sale', label: 'Продажа (sale)' },
  { value: 'lead', label: 'Лид / Холд (lead)' },
  { value: 'deposit', label: 'Депозит (deposit)' },
  { value: 'registration', label: 'Регистрация (registration)' },
  { value: 'rejected', label: 'Отклонён (rejected)' },
  { value: 'trash', label: 'Трэш (trash)' },
]

const LOG_COLUMNS: ColumnDef[] = RECENT_CLICKS_COLUMNS_OPTIONS.map((o) => ({
  id: o.value,
  label: o.label,
  align: o.value === 'latency' || o.value === 'revenue' ? 'right' : 'left',
}))

const DEFAULT_LOG_COLUMNS = [
  'datetime',
  'bot',
  'country',
  'ip',
  'isp',
  'device_type',
  'os',
  'browser',
  'campaign',
  'subid',
  'revenue',
  'destination',
  'latency',
]

interface LogFilterRow {
  id: string
  field: string
  op: 'eq' | 'neq' | 'contains' | 'not_contains'
  value: string
}

const LOG_FILTER_FIELDS: SelectOption[] = [
  'Кампания',
  'Страна',
  'Регион',
  'Город',
  'Поток',
  'Оффер',
  'Лендинг',
  'Домен',
  'Источник',
  'Устройство',
  'Модель телефона',
  'Тип соединения',
  'Провайдер / ISP',
  'Мобильный оператор',
  'Язык',
  'Sub ID 1',
  'Sub ID 2',
  'Sub ID 3',
  'Sub ID 4',
  'Sub ID 5',
  'Keyword',
  'Браузер',
  'Версия браузера',
  'ОС',
  'Версия ОС',
  'Вердикт',
  'Прокси / VPN',
  'Бот',
].map((f) => ({
  value: f,
  label: f === 'Бот' ? 'Бот (Да / Нет)' : f === 'Прокси / VPN' ? 'Прокси / VPN (Да / Нет)' : f,
}))

const LOG_FILTER_OPS: SelectOption[] = [
  { value: 'eq', label: 'Равно (=)' },
  { value: 'neq', label: 'Не равно (≠)' },
  { value: 'contains', label: 'Содержит' },
  { value: 'not_contains', label: 'Не содержит' },
]

interface LogsPageProps {
  dateRange: DateRange
  dictionaries?: Record<string, SelectOption[]>
  campaigns?: Campaign[]
  offers?: { id: string; name: string }[]
  landings?: { id: string; name: string }[]
  sources?: string[]
  domains?: string[]
  onNotify?: (text: string, type?: 'success' | 'error' | 'warning' | 'info') => void
}

export function LogsPage({
  dateRange,
  dictionaries = {},
  campaigns = [],
  offers = [],
  landings = [],
  sources = [],
  domains = [],
  onNotify,
}: LogsPageProps) {
  const [viewMode, setViewMode] = useHashTab<'clicks' | 'conversions' | 'postbacks'>('tab', 'clicks', LOG_TABS)
  const [verdictFilter, setVerdictFilter] = useState<'all' | 'allowed' | 'blocked'>('all')
  const [convStatusFilter, setConvStatusFilter] = useState<string>('all')
  const [quickFilter, setQuickFilter] = useState<'all' | 'clean' | 'bot' | 'proxy' | 'conv' | 'rev'>('all')
  const [logFilters, setLogFilters] = useState<LogFilterRow[]>([])
  const [search, setSearch] = useState(() => {
    try {
      const pending = sessionStorage.getItem('traxio_logs_search')
      if (pending) {
        sessionStorage.removeItem('traxio_logs_search')
        return pending
      }
    } catch {
      // ignore
    }
    return ''
  })
  const [logs, setLogs] = useState<ClickLogEntry[]>([])
  const [totalLogs, setTotalLogs] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [conversions, setConversions] = useState<any[]>([])
  const [editingConv, setEditingConv] = useState<{ clickId: string; tid: string; status: string; payout: string } | null>(null)
  const [deletingConv, setDeletingConv] = useState<any | null>(null)
  const [postbacks, setPostbacks] = useState<any[]>([])
  const [deletingPb, setDeletingPb] = useState<any | null>(null)
  const [selected, setSelected] = useState<ClickLogEntry | null>(null)
  const [liveConnected, setLiveConnected] = useState(false)
  const [colsOpen, setColsOpen] = useState(false)
  const [selectedCols, setSelectedCols] = useTableColumns('logs', DEFAULT_LOG_COLUMNS)
  const logColWidths = useColumnWidths('traxio_colw_logs', {
    event_id: 135,
    campaign: 150,
    flow: 160,
    ip: 155,
    region: 140,
    city: 140,
    device_model: 160,
    isp: 165,
    mobile_operator: 140,
    verdict_reason: 190,
    destination: 190,
    subid: 155,
    sub_id_2: 140,
    sub_id_3: 140,
    sub_id_4: 140,
    sub_id_5: 140,
    keyword: 150,
    referer: 165,
    user_agent: 210,
  })
  const convColWidths = useColumnWidths('traxio_colw_conversions', {
    campaign: 160,
    offer: 170,
    subId1: 155,
    clickId: 165,
  })
  const pbColWidths = useColumnWidths('traxio_colw_postbacks', {
    clickId: 150,
    url: 300,
  })

  useEffect(() => {
    const onDrill = (e: Event) => {
      const d = (e as CustomEvent<{ target?: string; value?: string; query?: string }>).detail
      const val = d?.value || d?.query
      if (d?.target === 'logs' && val) {
        setViewMode('clicks')
        setSearch(val)
      }
    }
    window.addEventListener('traxio:drilldown', onDrill)
    return () => window.removeEventListener('traxio:drilldown', onDrill)
  }, [setViewMode])

  const colMap = new Map(LOG_COLUMNS.map((c) => [c.id, c]))

  const getLogFieldOptions = (field: string): SelectOption[] => {
    switch (field) {
      case 'Страна':
        return dictionaries.country ?? []
      case 'Регион':
        return dictionaries.region ?? []
      case 'Город':
        return dictionaries.city ?? []
      case 'Язык':
        return dictionaries.language ?? []
      case 'Устройство':
        return dictionaries.device_type ?? []
      case 'Модель телефона':
        return dictionaries.device_model ?? []
      case 'ОС':
        return dictionaries.os ?? []
      case 'Браузер':
        return dictionaries.browser ?? []
      case 'Провайдер / ISP':
        return dictionaries.isp ?? []
      case 'Мобильный оператор':
        return dictionaries.operator ?? []
      case 'Тип соединения':
        return dictionaries.connection_type ?? []
      case 'Кампания':
        return campaigns.map((c) => ({ value: c.name, label: c.name }))
      case 'Оффер':
        return offers.map((o) => ({ value: o.name, label: o.name }))
      case 'Лендинг':
        return landings.map((l) => ({ value: l.name, label: l.name }))
      case 'Источник':
        return sources.map((s) => ({ value: s, label: s }))
      case 'Домен':
        return domains.map((d) => ({ value: d, label: d }))
      case 'Вердикт':
        return [
          { value: 'allowed', label: 'Пропущен (allowed)' },
          { value: 'bot', label: 'Бот (bot)' },
          { value: 'proxy', label: 'Прокси / VPN (proxy)' },
          { value: 'blocked', label: 'Клоака (blocked)' },
        ]
      default:
        return []
    }
  }

  const loadLogs = (append = false, overrideFilters?: LogFilterRow[]) => {
    if (viewMode === 'postbacks') {
      api
        .listPostbacks()
        .then((list) => setPostbacks(Array.isArray(list) ? list : []))
        .catch(() => {})
      return
    }
    if (viewMode === 'conversions') {
      api
        .listConversions({
          from: dateRange.from,
          to: dateRange.to,
          status: convStatusFilter,
          search,
          limit: 250,
        })
        .then((list) => setConversions(Array.isArray(list) ? list : []))
        .catch(() => {})
      return
    }
    const offset = append ? logs.length : 0
    if (append) setLoadingMore(true)
    const activeFilters = (overrideFilters ?? logFilters)
      .filter((f) => f.value.trim() !== '' || f.field === 'Бот' || f.field === 'Прокси / VPN')
      .map((f) => ({ field: f.field, op: f.op, value: f.value }))
    api
      .listLogs({
        verdict: verdictFilter,
        search,
        from: dateRange.from,
        to: dateRange.to,
        limit: 100,
        offset,
        filters: activeFilters,
      })
      .then((res) => {
        const items = Array.isArray(res) ? res : (res?.items ?? [])
        const total = Array.isArray(res) ? res.length : Number(res?.total ?? items.length)
        setLogs((prev) => (append ? [...prev, ...items] : items))
        setTotalLogs(total)
      })
      .catch(() => {})
      .finally(() => {
        if (append) setLoadingMore(false)
      })
  }

  useEffect(() => {
    loadLogs(false)
  }, [viewMode, verdictFilter, convStatusFilter, search, dateRange.from, dateRange.to])

  const hasActiveServerFilter =
    verdictFilter !== 'all' ||
    search.trim() !== '' ||
    logFilters.some((f) => f.value.trim() !== '' || f.field === 'Бот' || f.field === 'Прокси / VPN')

  useEffect(() => {
    const token = getAuthToken()
    if (!token) return
    const es = new EventSource(`/api/logs/stream?token=${encodeURIComponent(token)}`)
    es.onopen = () => setLiveConnected(true)
    es.onerror = () => setLiveConnected(false)
    es.onmessage = (evt) => {
      try {
        if (hasActiveServerFilter) return
        const entry = JSON.parse(evt.data) as ClickLogEntry
        // Only prepend live clicks if today (in system timezone) is inside the selected date range
        const d = getTodayInSystemTimezone()
        const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        if (today >= dateRange.from && today <= dateRange.to) {
          setLogs((prev) => [entry, ...prev].slice(0, 500))
          setTotalLogs((t) => t + 1)
        }
      } catch {
        // ignore ping
      }
    }
    return () => {
      es.close()
      setLiveConnected(false)
    }
  }, [dateRange.from, dateRange.to, hasActiveServerFilter])

  const renderLogCell = (col: string, entry: any) => {
    const isAllowed = entry.verdict === 'allowed'
    const colW = logColWidths.getWidth(col)
    switch (col) {
      case 'event_id':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
            <CopyableText text={String(entry.id ?? '')} maxWidth={colW ?? 135} />
          </td>
        )
      case 'datetime':
        return (
          <td key={col} className="py-2.5 px-3 font-mono text-slate-300 tabular-nums whitespace-nowrap">
            {entry.time}
          </td>
        )
      case 'campaign':
        return (
          <td key={col} className="py-2.5 px-3 font-medium text-slate-200 whitespace-nowrap">
            <TruncatedCell text={entry.campaign} maxWidth={colW ?? 150} />
          </td>
        )
      case 'flow':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
            <TruncatedCell text={entry.stream} maxWidth={colW ?? 160} />
          </td>
        )
      case 'os':
        return (
          <td key={col} className="py-2.5 px-3 whitespace-nowrap">
            <OSIcon value={entry.os} />
          </td>
        )
      case 'os_version':
        return (
          <td key={col} className="py-2.5 px-3 font-mono text-[12px] text-slate-300 whitespace-nowrap">
            <TruncatedCell text={entry.osVersion} maxWidth={colW ?? 110} mono />
          </td>
        )
      case 'browser':
        return (
          <td key={col} className="py-2.5 px-3 whitespace-nowrap">
            <BrowserIcon value={entry.browser} />
          </td>
        )
      case 'browser_version':
        return (
          <td key={col} className="py-2.5 px-3 font-mono text-[12px] text-slate-300 whitespace-nowrap">
            <TruncatedCell text={entry.browserVersion} maxWidth={colW ?? 120} mono />
          </td>
        )
      case 'ip':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-200 whitespace-nowrap">
            <CopyableText text={String(entry.ip ?? '')} compactIP maxWidth={colW ?? 155} />
          </td>
        )
      case 'country':
        return (
          <td key={col} className="py-2.5 px-3 whitespace-nowrap">
            <CountryBadge code={entry.country} />
          </td>
        )
      case 'region':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
            <TruncatedCell text={fmt(entry.region)} maxWidth={colW ?? 140} />
          </td>
        )
      case 'city':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
            <TruncatedCell text={fmt(entry.city)} maxWidth={colW ?? 140} />
          </td>
        )
      case 'language':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
            <TruncatedCell text={formatLanguageName(entry.language)} maxWidth={colW ?? 130} />
          </td>
        )
      case 'device_type':
        return (
          <td key={col} className="py-2.5 px-3 whitespace-nowrap">
            <DeviceIcon value={entry.device} />
          </td>
        )
      case 'device_model':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
            <TruncatedCell text={fmt(entry.deviceModel)} maxWidth={colW ?? 160} />
          </td>
        )
      case 'isp':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
            <TruncatedCell text={fmt(entry.isp)} maxWidth={colW ?? 165} />
          </td>
        )
      case 'mobile_operator':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
            <TruncatedCell text={fmt(entry.mobileOperator)} maxWidth={colW ?? 140} />
          </td>
        )
      case 'connection_type':
        return (
          <td key={col} className="py-2.5 px-3 whitespace-nowrap">
            <ConnectionIcon value={entry.connectionType} />
          </td>
        )
      case 'x_requested_with':
        return (
          <td key={col} className="py-2.5 px-3 whitespace-nowrap">
            <XRWIcon value={entry.xRequestedWith} />
          </td>
        )
      case 'bot':
        return (
          <td key={col} className="py-2.5 px-3 whitespace-nowrap">
            {isAllowed ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#10B981]/12 text-[#10B981] text-[11.5px] font-medium">
                  <ShieldCheck className="w-3 h-3" />
                  Пропущен
                </span>
                {Boolean(entry.isProxy) && (
                  <Tooltip content="Трафик через VPN / Дата-центр (пропущен на оффер)">
                    <span className="px-1.5 py-0.5 rounded bg-[#F59E0B]/15 text-[#FBBF24] text-[10.5px] font-medium">
                      VPN
                    </span>
                  </Tooltip>
                )}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F59E0B]/12 text-[#F59E0B] text-[11.5px] font-medium">
                  <ShieldAlert className="w-3 h-3" />
                  {entry.verdict === 'bot' ? 'Бот' : entry.verdict === 'proxy' ? 'Прокси' : 'Перехват'}
                </span>
                {Boolean(entry.isProxy) && entry.verdict !== 'proxy' && (
                  <Tooltip content="Трафик через VPN / Дата-центр">
                    <span className="px-1.5 py-0.5 rounded bg-[#F59E0B]/15 text-[#FBBF24] text-[10.5px] font-medium">
                      VPN
                    </span>
                  </Tooltip>
                )}
              </span>
            )}
          </td>
        )
      case 'verdict_reason':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
            <TruncatedCell text={entry.verdictReason} maxWidth={colW ?? 190} />
          </td>
        )
      case 'proxy':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
            {entry.isProxy || entry.verdict === 'proxy' ? 'Да' : 'Нет'}
          </td>
        )
      case 'destination':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
            <DestinationBadge
              destination={entry.destination}
              verdictReason={entry.verdictReason}
              maxWidth={colW ?? 190}
            />
          </td>
        )
      case 'conversion': {
        const hasConv = Number(entry.conversions ?? 0) > 0 || Boolean(entry.conversionStatus)
        const st = String(entry.conversionStatus || '').toLowerCase()
        return (
          <td key={col} className="py-2.5 px-3 whitespace-nowrap">
            {hasConv ? (
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                  st === 'rejected' || st === 'trash'
                    ? 'bg-[#F43F5E]/12 text-[#FDA4AF]'
                    : st === 'lead'
                      ? 'bg-[#3B82F6]/15 text-[#60A5FA]'
                      : 'bg-[#10B981]/15 text-[#34D399]'
                }`}
              >
                {st === 'sale' || st === 'approved' || st === 'confirmed' || st === 'deposit'
                  ? 'Продажа'
                  : st === 'lead'
                    ? 'Лид'
                    : st === 'rejected'
                      ? 'Отклон.'
                      : `Конв. (${entry.conversions})`}
              </span>
            ) : (
              <span className="text-slate-600">—</span>
            )}
          </td>
        )
      }
      case 'revenue': {
        const rev = Number(entry.revenue ?? 0)
        return (
          <td
            key={col}
            className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
              rev > 0 ? 'text-[#34D399] font-semibold' : 'text-slate-600'
            }`}
          >
            {rev > 0 ? `+$${rev.toFixed(2)}` : '—'}
          </td>
        )
      }
      case 'subid':
        return (
          <td key={col} className="py-2.5 px-3 text-[12px] text-[#93C5FD] whitespace-nowrap">
            <CopyableText text={String(entry.subId1 ?? '')} maxWidth={colW ?? 155} />
          </td>
        )
      case 'sub_id_2':
        return (
          <td key={col} className="py-2.5 px-3 text-[12px] text-slate-400 whitespace-nowrap">
            <TruncatedCell text={entry.subId2} maxWidth={colW ?? 140} mono />
          </td>
        )
      case 'sub_id_3':
        return (
          <td key={col} className="py-2.5 px-3 text-[12px] text-slate-400 whitespace-nowrap">
            <TruncatedCell text={entry.subId3} maxWidth={colW ?? 140} mono />
          </td>
        )
      case 'sub_id_4':
        return (
          <td key={col} className="py-2.5 px-3 text-[12px] text-slate-400 whitespace-nowrap">
            <TruncatedCell text={entry.subId4} maxWidth={colW ?? 140} mono />
          </td>
        )
      case 'sub_id_5':
        return (
          <td key={col} className="py-2.5 px-3 text-[12px] text-slate-400 whitespace-nowrap">
            <TruncatedCell text={entry.subId5} maxWidth={colW ?? 140} mono />
          </td>
        )
      case 'keyword':
        return (
          <td key={col} className="py-2.5 px-3 text-[12px] text-slate-400 whitespace-nowrap">
            <TruncatedCell text={entry.keyword} maxWidth={colW ?? 150} mono />
          </td>
        )
      case 'referer':
        return (
          <td key={col} className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
            <TruncatedCell text={entry.referer || '(пусто)'} maxWidth={colW ?? 165} />
          </td>
        )
      case 'user_agent':
        return (
          <td key={col} className="py-2.5 px-3 text-[11.5px] text-slate-400 whitespace-nowrap">
            <TruncatedCell text={entry.userAgent} maxWidth={colW ?? 210} mono />
          </td>
        )
      case 'latency':
        return (
          <td key={col} className="py-2.5 px-3 text-right font-mono text-[#10B981] tabular-nums whitespace-nowrap">
            {Number(entry.latencyMs ?? 0).toFixed(2)} мс
          </td>
        )
      default:
        return (
          <td key={col} className="py-2.5 px-3 text-slate-500">
            —
          </td>
        )
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Switch: Clicks Log vs Conversions vs Postback Log */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0D121D] border border-[#1E2638] text-[12.5px]">
            <button
              onClick={() => setViewMode('clicks')}
              className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'clicks' ? 'bg-[#3B82F6] text-white font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Логи кликов
            </button>
            <button
              onClick={() => setViewMode('conversions')}
              className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'conversions' ? 'bg-[#3B82F6] text-white font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Конверсии
            </button>
            <button
              onClick={() => setViewMode('postbacks')}
              className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'postbacks' ? 'bg-[#3B82F6] text-white font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Лог постбэков
            </button>
          </div>

          {viewMode === 'conversions' && (
            <>
              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Click ID, TID, Sub ID, оффер..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#111622] border border-[#1E2638] focus:border-[#3B82F6] text-[13px] text-white placeholder-slate-500 focus:outline-none"
                />
              </div>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#111622] border border-[#1E2638] text-[12px] overflow-x-auto max-w-full">
                {[
                  { id: 'all', label: 'Все' },
                  { id: 'sale', label: 'Продажи' },
                  { id: 'lead', label: 'Лиды' },
                  { id: 'deposit', label: 'Депозиты' },
                  { id: 'rejected', label: 'Отклонённые' },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setConvStatusFilter(st.id)}
                    className={`px-2.5 py-1.5 rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                      convStatusFilter === st.id
                        ? 'bg-[#1E2638] text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {viewMode === 'clicks' && (
            <>
              <div className="relative w-full sm:w-60">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="IP, ISP, страна, Sub ID, кампания..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#111622] border border-[#1E2638] focus:border-[#3B82F6] text-[13px] text-white placeholder-slate-500 focus:outline-none"
                />
              </div>

              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#111622] border border-[#1E2638] text-[12.5px]">
                {(
                  [
                    { id: 'all', label: 'Все' },
                    { id: 'allowed', label: 'Пропущены' },
                    { id: 'blocked', label: 'Клоака / Боты' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setVerdictFilter(t.id)}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                      verdictFilter === t.id
                        ? 'bg-[#1E2638] text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === 'clicks' && (
            <>
              <span className="inline-flex items-center gap-1.5 h-8.5 px-3 rounded-lg bg-[#111622] border border-[#1E2638] text-[12px] text-slate-300">
                <span className="text-slate-500">За период:</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {totalLogs.toLocaleString('ru-RU')}
                </span>
              </span>
              <Tooltip content="Добавить фильтр по стране, Sub ID, ОС, браузеру, устройству и др.">
                <button
                  type="button"
                  onClick={() =>
                    setLogFilters((prev) => [
                      ...prev,
                      { id: `lf-${Date.now()}`, field: 'Страна', op: 'eq', value: '' },
                    ])
                  }
                  className={`inline-flex items-center justify-center gap-1.5 h-8.5 px-3 rounded-lg border text-[12.5px] leading-none transition-colors cursor-pointer ${
                    logFilters.length > 0
                      ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-[#60A5FA]'
                      : 'bg-[#111622] border-[#1E2638] hover:border-[#3B82F6]/60 text-[#60A5FA]'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  <span>Фильтр{logFilters.length > 0 ? ` (${logFilters.length})` : ''}</span>
                </button>
              </Tooltip>
              <Tooltip content="Настроить колонки таблицы">
                <button
                  type="button"
                  onClick={() => setColsOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 h-8.5 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] leading-none text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  <Settings2 className="w-4 h-4 text-[#60A5FA]" />
                  <span className="hidden sm:inline leading-none">Колонки</span>
                </button>
              </Tooltip>
            </>
          )}
          <Tooltip content="Обновить">
            <button
              type="button"
              onClick={() => loadLogs(false)}
              className="h-8.5 w-8.5 flex items-center justify-center rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-slate-300 hover:text-white cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
          <span
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[12px] ${
              liveConnected
                ? 'bg-[#10B981]/10 border-[#10B981]/25 text-[#10B981]'
                : 'bg-[#111622] border-[#1E2638] text-slate-400'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${liveConnected ? 'animate-pulse' : ''}`} />
            {liveConnected ? 'Live SSE подключён' : 'Подключение...'}
          </span>
        </div>
      </div>

      {viewMode === 'conversions' ? (
        <div className="space-y-3">
          {conversions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#111622] border border-[#1E2638] text-[12.5px]">
              <span className="text-slate-400">
                Найдено конверсий: <span className="font-mono font-semibold text-white">{conversions.length}</span>
              </span>
              <span className="text-slate-400">
                Сумма выплат:{' '}
                <span className="font-mono font-semibold text-[#10B981]">
                  ${conversions.reduce((acc, c) => acc + Number(c.payout ?? 0), 0).toFixed(2)}
                </span>
              </span>
            </div>
          )}
          <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-max min-w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                  <th className="relative py-3 px-4 whitespace-nowrap select-none" style={{ width: `${convColWidths.getWidth('time', 135)}px`, maxWidth: `${convColWidths.getWidth('time', 135)}px` }}>
                    <TableHeaderLabel label="Время" />
                    <ColumnResizeHandle colId="time" currentWidth={convColWidths.getWidth('time', 135)} onResize={convColWidths.setWidth} onReset={convColWidths.resetWidth} />
                  </th>
                  <th className="relative py-3 px-3 whitespace-nowrap select-none" style={{ width: `${convColWidths.getWidth('campaign', 160)}px`, maxWidth: `${convColWidths.getWidth('campaign', 160)}px` }}>
                    <TableHeaderLabel label="Кампания" />
                    <ColumnResizeHandle colId="campaign" currentWidth={convColWidths.getWidth('campaign', 160)} onResize={convColWidths.setWidth} onReset={convColWidths.resetWidth} />
                  </th>
                  <th className="relative py-3 px-3 whitespace-nowrap select-none" style={{ width: `${convColWidths.getWidth('offer', 170)}px`, maxWidth: `${convColWidths.getWidth('offer', 170)}px` }}>
                    <TableHeaderLabel label="Оффер" />
                    <ColumnResizeHandle colId="offer" currentWidth={convColWidths.getWidth('offer', 170)} onResize={convColWidths.setWidth} onReset={convColWidths.resetWidth} />
                  </th>
                  <th className="relative py-3 px-3 whitespace-nowrap select-none" style={{ width: `${convColWidths.getWidth('subId1', 155)}px`, maxWidth: `${convColWidths.getWidth('subId1', 155)}px` }}>
                    <TableHeaderLabel label="Sub ID 1" />
                    <ColumnResizeHandle colId="subId1" currentWidth={convColWidths.getWidth('subId1', 155)} onResize={convColWidths.setWidth} onReset={convColWidths.resetWidth} />
                  </th>
                  <th className="relative py-3 px-3 whitespace-nowrap select-none" style={{ width: `${convColWidths.getWidth('country', 90)}px`, maxWidth: `${convColWidths.getWidth('country', 90)}px` }}>
                    <TableHeaderLabel label="Страна" />
                    <ColumnResizeHandle colId="country" currentWidth={convColWidths.getWidth('country', 90)} onResize={convColWidths.setWidth} onReset={convColWidths.resetWidth} />
                  </th>
                  <th className="relative py-3 px-3 whitespace-nowrap select-none" style={{ width: `${convColWidths.getWidth('status', 110)}px`, maxWidth: `${convColWidths.getWidth('status', 110)}px` }}>
                    <TableHeaderLabel label="Статус" />
                    <ColumnResizeHandle colId="status" currentWidth={convColWidths.getWidth('status', 110)} onResize={convColWidths.setWidth} onReset={convColWidths.resetWidth} />
                  </th>
                  <th className="relative py-3 px-3 text-right whitespace-nowrap select-none" style={{ width: `${convColWidths.getWidth('payout', 95)}px`, maxWidth: `${convColWidths.getWidth('payout', 95)}px` }}>
                    <TableHeaderLabel label="Выплата" />
                    <ColumnResizeHandle colId="payout" currentWidth={convColWidths.getWidth('payout', 95)} onResize={convColWidths.setWidth} onReset={convColWidths.resetWidth} />
                  </th>
                  <th className="relative py-3 px-3 whitespace-nowrap select-none" style={{ width: `${convColWidths.getWidth('clickId', 165)}px`, maxWidth: `${convColWidths.getWidth('clickId', 165)}px` }}>
                    <TableHeaderLabel label="Click ID / TID" />
                    <ColumnResizeHandle colId="clickId" currentWidth={convColWidths.getWidth('clickId', 165)} onResize={convColWidths.setWidth} onReset={convColWidths.resetWidth} />
                  </th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2638]/70">
                {conversions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-500">
                      Конверсий за выбранный период нет
                    </td>
                  </tr>
                ) : (
                  conversions.map((cv, idx) => {
                    const st = String(cv.status || '').toLowerCase()
                    const isConfirmed = st === 'sale' || st === 'deposit'
                    const isRej = st === 'rejected' || st === 'trash'
                    return (
                      <tr
                        key={`${cv.clickId}-${cv.tid || idx}`}
                        className={`hover:bg-[#161C2C]/70 transition-colors ${
                          isConfirmed
                            ? 'border-l-2 border-l-[#10B981] bg-[#10B981]/[0.03]'
                            : isRej
                              ? 'border-l-2 border-l-[#F43F5E]/70'
                              : 'border-l-2 border-l-[#3B82F6]/60'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-mono text-slate-300 whitespace-nowrap">{cv.time}</td>
                        <td className="py-2.5 px-3 text-slate-200 font-medium whitespace-nowrap">
                          <TruncatedCell text={cv.campaign} maxWidth={convColWidths.getWidth('campaign', 160)} />
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                          <TruncatedCell text={cv.offer} maxWidth={convColWidths.getWidth('offer', 170)} />
                        </td>
                        <td className="py-2.5 px-3 text-[#93C5FD] whitespace-nowrap">
                          <TruncatedCell text={cv.subId1} maxWidth={convColWidths.getWidth('subId1', 155)} mono />
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {cv.country ? <CountryBadge code={cv.country} /> : '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                              isRej
                                ? 'bg-[#F43F5E]/12 text-[#FDA4AF]'
                                : st === 'lead'
                                  ? 'bg-[#3B82F6]/15 text-[#60A5FA]'
                                  : 'bg-[#10B981]/15 text-[#34D399]'
                            }`}
                          >
                            {st === 'sale'
                              ? 'Продажа'
                              : st === 'deposit'
                                ? 'Депозит'
                                : st === 'lead'
                                  ? 'Лид'
                                  : st === 'registration'
                                    ? 'Регистрация'
                                    : st === 'rejected'
                                      ? 'Отклонён'
                                      : st === 'trash'
                                        ? 'Трэш'
                                        : st}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#10B981] tabular-nums whitespace-nowrap">
                          ${Number(cv.payout ?? 0).toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11.5px] text-slate-400 whitespace-nowrap">
                          <CopyableText text={String(cv.clickId ?? '')} maxWidth={convColWidths.getWidth('clickId', 165)} />
                          {cv.tid && (
                            <div className="text-[10.5px] text-slate-500 mt-0.5">
                              <TruncatedCell text={`TID: ${cv.tid}`} maxWidth={convColWidths.getWidth('clickId', 165)} mono />
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Tooltip content="Изменить статус или выплату">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingConv({
                                    clickId: cv.clickId,
                                    tid: cv.tid || '',
                                    status: cv.status || 'sale',
                                    payout: String(Number(cv.payout ?? 0)),
                                  })
                                }
                                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] cursor-pointer transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </Tooltip>
                            <Tooltip content="Удалить конверсию">
                              <button
                                type="button"
                                onClick={() => setDeletingConv(cv)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </Tooltip>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      ) : viewMode === 'postbacks' ? (
        <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-max min-w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                  <th className="relative overflow-hidden py-3 px-4 whitespace-nowrap select-none" style={{ width: `${pbColWidths.getWidth('time', 135)}px`, maxWidth: `${pbColWidths.getWidth('time', 135)}px` }}>
                    <TableHeaderLabel label="Время" />
                    <ColumnResizeHandle colId="time" currentWidth={pbColWidths.getWidth('time', 135)} onResize={pbColWidths.setWidth} onReset={pbColWidths.resetWidth} />
                  </th>
                  <th className="relative overflow-hidden py-3 px-3 whitespace-nowrap select-none" style={{ width: `${pbColWidths.getWidth('direction', 115)}px`, maxWidth: `${pbColWidths.getWidth('direction', 115)}px` }}>
                    <TableHeaderLabel label="Направление" />
                    <ColumnResizeHandle colId="direction" currentWidth={pbColWidths.getWidth('direction', 115)} onResize={pbColWidths.setWidth} onReset={pbColWidths.resetWidth} />
                  </th>
                  <th className="relative overflow-hidden py-3 px-3 whitespace-nowrap select-none" style={{ width: `${pbColWidths.getWidth('clickId', 150)}px`, maxWidth: `${pbColWidths.getWidth('clickId', 150)}px` }}>
                    <TableHeaderLabel label="Click ID" />
                    <ColumnResizeHandle colId="clickId" currentWidth={pbColWidths.getWidth('clickId', 150)} onResize={pbColWidths.setWidth} onReset={pbColWidths.resetWidth} />
                  </th>
                  <th className="relative overflow-hidden py-3 px-3 whitespace-nowrap select-none" style={{ width: `${pbColWidths.getWidth('status', 95)}px`, maxWidth: `${pbColWidths.getWidth('status', 95)}px` }}>
                    <TableHeaderLabel label="Статус" />
                    <ColumnResizeHandle colId="status" currentWidth={pbColWidths.getWidth('status', 95)} onResize={pbColWidths.setWidth} onReset={pbColWidths.resetWidth} />
                  </th>
                  <th className="relative overflow-hidden py-3 px-3 text-right whitespace-nowrap select-none" style={{ width: `${pbColWidths.getWidth('payout', 95)}px`, maxWidth: `${pbColWidths.getWidth('payout', 95)}px` }}>
                    <TableHeaderLabel label="Выплата" />
                    <ColumnResizeHandle colId="payout" currentWidth={pbColWidths.getWidth('payout', 95)} onResize={pbColWidths.setWidth} onReset={pbColWidths.resetWidth} />
                  </th>
                  <th className="relative overflow-hidden py-3 px-3 whitespace-nowrap select-none" style={{ width: `${pbColWidths.getWidth('http', 75)}px`, maxWidth: `${pbColWidths.getWidth('http', 75)}px` }}>
                    <TableHeaderLabel label="HTTP" />
                    <ColumnResizeHandle colId="http" currentWidth={pbColWidths.getWidth('http', 75)} onResize={pbColWidths.setWidth} onReset={pbColWidths.resetWidth} />
                  </th>
                  <th className="relative overflow-hidden py-3 px-4 whitespace-nowrap select-none" style={{ width: `${pbColWidths.getWidth('url', 300)}px`, maxWidth: `${pbColWidths.getWidth('url', 300)}px` }}>
                    <TableHeaderLabel label="URL / Детали" />
                    <ColumnResizeHandle colId="url" currentWidth={pbColWidths.getWidth('url', 300)} onResize={pbColWidths.setWidth} onReset={pbColWidths.resetWidth} />
                  </th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2638]/70 font-mono">
                {postbacks.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center font-sans text-slate-500">
                      Постбэков пока нет — отправьте тестовый S2S Postback из деталей любого клика
                    </td>
                  </tr>
                ) : (
                  postbacks.map((pb) => (
                    <tr key={pb.id} className="hover:bg-[#161C2C]/70">
                      <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{pb.time}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-sans font-medium ${
                            pb.direction === 'in'
                              ? 'bg-[#3B82F6]/15 text-[#60A5FA]'
                              : 'bg-[#A78BFA]/15 text-[#C4B5FD]'
                          }`}
                        >
                          {pb.direction === 'in' ? 'Входящий' : 'Исходящий'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-200 whitespace-nowrap">
                        <CopyableText text={String(pb.clickId ?? '')} maxWidth={pbColWidths.getWidth('clickId', 150)} />
                      </td>
                      <td className="py-3 px-3 text-[#10B981] whitespace-nowrap">{pb.status}</td>
                      <td className="py-3 px-3 text-right text-[#10B981] whitespace-nowrap">
                        ${Number(pb.payout ?? 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={pb.httpCode >= 200 && pb.httpCode < 300 ? 'text-[#10B981]' : 'text-[#FB7185]'}>
                          {pb.httpCode}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                        <TruncatedCell text={pb.url} maxWidth={pbColWidths.getWidth('url', 300)} mono />
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          aria-label="Удалить постбэк"
                          title="Удалить постбэк и конверсию из статистики"
                          onClick={() => setDeletingPb(pb)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Custom ClickHouse Filter Builder (same style as Reports) */}
          {logFilters.length > 0 && (
            <div className="bg-[#111622] border border-[#1E2638] rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-slate-400">
                  Фильтры логов ClickHouse ({logFilters.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setLogFilters((prev) => [
                        ...prev,
                        { id: `lf-${Date.now()}`, field: 'Sub ID 1', op: 'eq', value: '' },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-[11.5px] text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Добавить ещё
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLogFilters([])
                      loadLogs(false, [])
                    }}
                    className="text-[11.5px] text-slate-500 hover:text-[#FDA4AF] cursor-pointer"
                  >
                    Сбросить
                  </button>
                  <button
                    type="button"
                    onClick={() => loadLogs(false)}
                    className="h-7 px-3 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[12px] font-medium cursor-pointer"
                  >
                    Применить
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {logFilters.map((f) => {
                  const isBool = f.field === 'Бот' || f.field === 'Прокси / VPN'
                  const fieldOpts = getLogFieldOptions(f.field)
                  const isGeoSearch = f.field === 'Регион' || f.field === 'Город'
                  const isDevSearch = f.field === 'Модель телефона'
                  return (
                    <div
                      key={f.id}
                      className="grid grid-cols-1 sm:grid-cols-[180px_145px_1fr_36px] gap-2 items-center"
                    >
                      <CustomSelect
                        searchable
                        value={f.field}
                        options={LOG_FILTER_FIELDS}
                        onChange={(val) =>
                          setLogFilters((prev) =>
                            prev.map((x) =>
                              x.id === f.id
                                ? { ...x, field: val, value: val === 'Бот' || val === 'Прокси / VPN' ? 'Да' : '' }
                                : x,
                            ),
                          )
                        }
                      />
                      <CustomSelect
                        value={f.op}
                        options={isBool ? LOG_FILTER_OPS.slice(0, 2) : LOG_FILTER_OPS}
                        onChange={(val) =>
                          setLogFilters((prev) =>
                            prev.map((x) => (x.id === f.id ? { ...x, op: val as LogFilterRow['op'] } : x)),
                          )
                        }
                      />
                      {isBool ? (
                        <CustomSelect
                          value={f.value || 'Да'}
                          options={[
                            { value: 'Да', label: 'Да' },
                            { value: 'Нет', label: 'Нет' },
                          ]}
                          onChange={(val) =>
                            setLogFilters((prev) =>
                              prev.map((x) => (x.id === f.id ? { ...x, value: val } : x)),
                            )
                          }
                        />
                      ) : fieldOpts.length > 0 || isGeoSearch || isDevSearch ? (
                        <HybridCombobox
                          value={f.value}
                          options={fieldOpts}
                          onChange={(val) =>
                            setLogFilters((prev) =>
                              prev.map((x) => (x.id === f.id ? { ...x, value: val } : x)),
                            )
                          }
                          onEnter={() => loadLogs(false)}
                          onAsyncSearch={
                            isGeoSearch
                              ? async (q) => {
                                  const res = await api.searchGeoDictionary(
                                    f.field === 'Регион' ? 'region' : 'city',
                                    q,
                                  )
                                  return res.items || []
                                }
                              : isDevSearch
                                ? async (q) => {
                                    const res = await api.searchDeviceDictionary(q)
                                    return res.items || []
                                  }
                                : undefined
                          }
                          placeholder={
                            isGeoSearch
                              ? 'Поиск по всем странам (RU / EN)...'
                              : 'Выберите из списка или введите своё...'
                          }
                        />
                      ) : (
                        <input
                          value={f.value}
                          onChange={(e) =>
                            setLogFilters((prev) =>
                              prev.map((x) => (x.id === f.id ? { ...x, value: e.target.value } : x)),
                            )
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') loadLogs(false)
                          }}
                          placeholder="Значение (напр. US, vvideo, Dating LP)..."
                          className="w-full min-w-0 h-9.5 px-3 rounded-lg bg-[#0A0D14] border border-[#1E2638] focus:border-[#3B82F6] text-[12.5px] text-white placeholder-slate-500 focus:outline-none"
                        />
                      )}
                      <button
                        type="button"
                        aria-label="Удалить фильтр"
                        onClick={() => {
                          const next = logFilters.filter((x) => x.id !== f.id)
                          setLogFilters(next)
                          loadLogs(false, next)
                        }}
                        className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Quick Filter Pills with live counts */}
          {(() => {
            const counts = {
              all: logs.length,
              clean: logs.filter((l: any) => l.verdict === 'allowed' && !l.isProxy).length,
              bot: logs.filter((l: any) => l.verdict === 'bot' || l.verdict === 'blocked').length,
              proxy: logs.filter((l: any) => l.isProxy || l.verdict === 'proxy').length,
              conv: logs.filter((l: any) => Boolean(l.conversionStatus)).length,
              rev: logs.filter((l: any) => Number(l.revenue) > 0).length,
            }
            const pills: { id: typeof quickFilter; label: string; count: number; accent: string }[] = [
              { id: 'all', label: 'Все', count: counts.all, accent: 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-[#60A5FA]' },
              { id: 'clean', label: 'Чистые', count: counts.clean, accent: 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]' },
              { id: 'bot', label: 'Боты', count: counts.bot, accent: 'bg-[#F43F5E]/15 border-[#F43F5E]/50 text-[#FDA4AF]' },
              { id: 'proxy', label: 'Прокси / VPN', count: counts.proxy, accent: 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#FBBF24]' },
              { id: 'conv', label: 'С конверсией', count: counts.conv, accent: 'bg-[#10B981]/15 border-[#10B981]/50 text-[#34D399]' },
              { id: 'rev', label: 'С доходом', count: counts.rev, accent: 'bg-[#10B981]/20 border-[#10B981]/60 text-[#34D399]' },
            ]
            return (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {pills.map((p) => {
                  const active = quickFilter === p.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setQuickFilter(p.id)}
                      className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[12px] whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                        active
                          ? `${p.accent} font-medium`
                          : 'bg-[#111622] border-[#1E2638] text-slate-400 hover:text-slate-200 hover:border-[#2C3752]'
                      }`}
                    >
                      <span>{p.label}</span>
                      <span className="font-mono text-[11px] opacity-75 tabular-nums">{p.count}</span>
                    </button>
                  )
                })}
              </div>
            )
          })()}

          <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-max min-w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                    {selectedCols.map((colId) => {
                      const col = colMap.get(colId)
                      if (!col) return null
                      const w = logColWidths.getWidth(colId)
                      return (
                        <th
                          key={colId}
                          style={logColWidths.getColStyle(colId)}
                          className={`relative overflow-hidden py-3 px-3 whitespace-nowrap select-none ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          }`}
                        >
                          <TableHeaderLabel label={col.label} />
                          <ColumnResizeHandle
                            colId={colId}
                            currentWidth={w}
                            onResize={logColWidths.setWidth}
                            onReset={logColWidths.resetWidth}
                          />
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2638]/70 text-[12.5px]">
                  {(() => {
                    const visibleLogs = logs.filter((l: any) => {
                      if (quickFilter === 'clean') return l.verdict === 'allowed' && !l.isProxy
                      if (quickFilter === 'bot') return l.verdict === 'bot' || l.verdict === 'blocked'
                      if (quickFilter === 'proxy') return Boolean(l.isProxy) || l.verdict === 'proxy'
                      if (quickFilter === 'conv') return Boolean(l.conversionStatus)
                      if (quickFilter === 'rev') return Number(l.revenue) > 0
                      return true
                    })
                    if (visibleLogs.length === 0) {
                      return (
                        <tr>
                          <td colSpan={Math.max(selectedCols.length, 1)} className="py-10 text-center text-slate-500">
                            {logs.length === 0
                              ? 'Кликов пока нет — перейдите по трекинг-ссылке кампании'
                              : 'Нет кликов, подходящих под выбранный фильтр'}
                          </td>
                        </tr>
                      )
                    }
                    return visibleLogs.map((entry: any) => {
                      const hasRevenue = Number(entry.revenue) > 0 || Number(entry.conversions ?? 0) > 0 || Boolean(entry.conversionStatus)
                      const rowAccent = hasRevenue
                        ? 'border-l-2 border-l-[#10B981] bg-[#10B981]/[0.04]'
                        : entry.verdict === 'bot' || entry.verdict === 'blocked'
                          ? 'border-l-2 border-l-[#F43F5E]/70'
                          : entry.isProxy || entry.verdict === 'proxy'
                            ? 'border-l-2 border-l-[#F59E0B]/70'
                            : 'border-l-2 border-l-transparent'
                      return (
                        <tr
                          key={entry.id}
                          onClick={() => setSelected(entry)}
                          className={`hover:bg-[#161C2C]/80 cursor-pointer transition-colors ${rowAccent}`}
                        >
                          {selectedCols.map((colId) => renderLogCell(colId, entry))}
                        </tr>
                      )
                    })
                  })()}
              </tbody>
            </table>
          </div>

          {logs.length < totalLogs && (
            <div className="flex items-center justify-center py-3 border-t border-[#1E2638] bg-[#0D111A]/40">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => loadLogs(true)}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#161C2C] hover:bg-[#1E2638] border border-[#2C3752] disabled:opacity-50 text-[12.5px] font-medium text-slate-200 cursor-pointer transition-colors"
              >
                {loadingMore
                  ? 'Загрузка...'
                  : `Загрузить ещё (показано ${logs.length.toLocaleString('ru-RU')} из ${totalLogs.toLocaleString('ru-RU')})`}
              </button>
            </div>
          )}
        </div>
      </div>
    )}

      <ConfirmDeleteModal
        open={Boolean(deletingConv)}
        title="Удалить конверсию?"
        description={
          deletingConv
            ? `Конверсия по клику ${deletingConv.clickId} (${deletingConv.status}, $${Number(deletingConv.payout ?? 0).toFixed(2)}) будет удалена из статистики ClickHouse.`
            : ''
        }
        confirmLabel="Удалить"
        onClose={() => setDeletingConv(null)}
        onConfirm={async () => {
          if (!deletingConv) return
          try {
            await api.deleteConversion(deletingConv.clickId, deletingConv.tid)
            onNotify?.('Конверсия удалена', 'success')
            setDeletingConv(null)
            loadLogs(false)
          } catch (e) {
            onNotify?.(e instanceof Error ? e.message : 'Ошибка удаления', 'error')
          }
        }}
      />

      <DialogShell
        open={Boolean(editingConv)}
        onClose={() => setEditingConv(null)}
        maxWidthClass="max-w-sm"
        title="Редактировать конверсию"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingConv(null)}
              className="h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-[12.5px] text-slate-300 hover:text-white cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!editingConv) return
                try {
                  await api.updateConversion(editingConv.clickId, {
                    tid: editingConv.tid,
                    status: editingConv.status,
                    payout: parseFloat(editingConv.payout) || 0,
                  })
                  onNotify?.('Конверсия обновлена', 'success')
                  setEditingConv(null)
                  loadLogs(false)
                } catch (e) {
                  onNotify?.(e instanceof Error ? e.message : 'Ошибка обновления', 'error')
                }
              }}
              className="h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-[12.5px] font-medium text-white cursor-pointer"
            >
              Сохранить
            </button>
          </div>
        }
      >
        {editingConv && (
          <div className="space-y-3 text-[13px]">
            <div className="text-[12px] text-slate-400">
              Click ID: <span className="font-mono text-slate-200">{editingConv.clickId}</span>
            </div>
            <div className="space-y-1.5">
              <label className="text-[12px] text-slate-400">Статус</label>
              <CustomSelect
                value={editingConv.status}
                options={CONV_STATUS_OPTIONS}
                onChange={(status) => setEditingConv({ ...editingConv, status })}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[12px] text-slate-400">Выплата (USD)</label>
              <input
                type="number"
                step="0.01"
                value={editingConv.payout}
                onChange={(e) => setEditingConv({ ...editingConv, payout: e.target.value })}
                className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[13px] text-white focus:outline-none"
              />
            </div>
          </div>
        )}
      </DialogShell>

      <ConfirmDeleteModal
        open={Boolean(deletingPb)}
        title="Удалить постбэк и конверсию?"
        description={
          deletingPb
            ? `Постбэк по клику ${deletingPb.clickId} (${deletingPb.status}, $${Number(deletingPb.payout ?? 0).toFixed(2)}) будет удалён из журнала и из статистики доходов ClickHouse.`
            : ''
        }
        confirmLabel="Удалить навсегда"
        onClose={() => setDeletingPb(null)}
        onConfirm={async () => {
          if (!deletingPb) return
          try {
            await api.deletePostback(deletingPb.id)
            setPostbacks((prev) => prev.filter((x) => x.id !== deletingPb.id))
            onNotify?.('Постбэк и конверсия удалены из статистики', 'success')
          } catch (err) {
            onNotify?.(err instanceof Error ? err.message : 'Ошибка удаления постбэка', 'error')
          }
        }}
      />

      <ColumnsSelectorModal
        open={colsOpen}
        title="Выбор колонок — Логи кликов"
        allColumns={LOG_COLUMNS}
        selectedIds={selectedCols}
        defaultIds={DEFAULT_LOG_COLUMNS}
        onClose={() => setColsOpen(false)}
        onApply={setSelectedCols}
      />

      <ClickDetailsModal click={selected} onClose={() => setSelected(null)} />
    </div>
  )
}
