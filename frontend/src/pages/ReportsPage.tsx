import { useEffect, useState } from 'react'
import { Download, Play, Layers, ArrowUp, ArrowDown, Filter, Plus, Trash2, Settings2, Bookmark, BookmarkPlus, X, BarChart3 } from 'lucide-react'
import { ResponsiveContainer, ComposedChart, Area, Bar, XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip } from 'recharts'
import { CustomSelect, type SelectOption } from '../components/ui/CustomSelect'
import { HybridCombobox } from '../components/ui/HybridCombobox'
import { ColumnsSelectorModal, useTableColumns, type ColumnDef } from '../components/ui/ColumnsSelectorModal'
import { DateRangePicker, type DateRange } from '../components/ui/DateRangePicker'
import { Tooltip } from '../components/ui/Tooltip'
import { CountryBadge } from '../components/ui/MetaIcons'
import type { Campaign } from '../types/traxio'
import { api } from '../api/client'
import { formatLanguageName } from '../utils/languageNames'
import { TruncatedCell, TableHeaderLabel } from '../components/ui/TruncatedCell'
import { ColumnResizeHandle, useColumnWidths } from '../hooks/useColumnWidths'

interface ReportRow {
  group: string
  clicks: number
  unique: number
  bots: number
  botsPercent: number
  proxies: number
  lpCtr: number
  leads: number
  cr: number
  ucr: number
  ratio?: number
  epc: number
  epu?: number
  ecpm: number
  cost: number
  revenue: number
  profit: number
  roi: number
}

interface ReportFilterRow {
  id: string
  field: string
  op: 'eq' | 'neq' | 'contains' | 'not_contains'
  value: string
}

interface SavedReportPreset {
  id: string
  name: string
  g1: string
  g2: string
  g3: string
  filters: ReportFilterRow[]
  selectedCols?: string[]
  sortCol?: keyof ReportRow
  sortDir?: 'desc' | 'asc'
}

const SAVED_REPORTS_KEY = 'saved_reports_v1'

const TIME_GROUP_FIELDS = ['День', 'Час', 'Месяц', 'День недели']

const GROUP_FIELDS = [
  ...TIME_GROUP_FIELDS,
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
]

const GROUP_OPTIONS: SelectOption[] = GROUP_FIELDS.map((g) => ({ value: g, label: g }))
const OPTIONAL_GROUP_OPTIONS: SelectOption[] = [
  { value: '', label: '— Не группировать —' },
  ...GROUP_OPTIONS,
]

const FILTER_FIELD_OPTIONS: SelectOption[] = GROUP_OPTIONS.filter(
  (o) => !TIME_GROUP_FIELDS.includes(o.value),
).map((o) =>
  o.value === 'Бот'
    ? { value: 'Бот', label: 'Бот (Да / Нет)' }
    : o.value === 'Прокси / VPN'
      ? { value: 'Прокси / VPN', label: 'Прокси / VPN (Да / Нет)' }
      : o,
)

const OP_OPTIONS: SelectOption[] = [
  { value: 'eq', label: 'Равно (=)' },
  { value: 'neq', label: 'Не равно (≠)' },
  { value: 'contains', label: 'Содержит' },
  { value: 'not_contains', label: 'Не содержит' },
]

const REPORT_COLUMNS: ColumnDef[] = [
  { id: 'clicks', label: 'Клики', align: 'right' },
  { id: 'unique', label: 'Уники', align: 'right' },
  { id: 'bots', label: 'Боты', align: 'right' },
  { id: 'botsPercent', label: 'Боты %', align: 'right' },
  { id: 'proxies', label: 'Прокси / VPN', align: 'right' },
  { id: 'leads', label: 'Конверсии', align: 'right' },
  { id: 'ratio', label: 'Ратио', align: 'right' },
  { id: 'cr', label: 'CR', align: 'right' },
  { id: 'ucr', label: 'uCR', align: 'right' },
  { id: 'epu', label: 'EPU', align: 'right' },
  { id: 'epc', label: 'EPC', align: 'right' },
  { id: 'ecpm', label: 'eCPM', align: 'right' },
  { id: 'cost', label: 'Расход', align: 'right' },
  { id: 'revenue', label: 'Доход', align: 'right' },
  { id: 'profit', label: 'Профит', align: 'right' },
  { id: 'roi', label: 'ROI', align: 'right' },
]

const DEFAULT_REPORT_COLS = ['clicks', 'unique', 'botsPercent', 'leads', 'cr', 'ecpm', 'cost', 'revenue', 'profit', 'roi']

interface ReportsPageProps {
  dateRange: DateRange
  dictionaries?: Record<string, SelectOption[]>
  campaigns?: Campaign[]
  offers?: { id: string; name: string }[]
  landings?: { id: string; name: string }[]
  sources?: string[]
  domains?: string[]
}

const WEEKDAY_ORDER = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье']

const QUICK_REPORT_TABS = [
  { id: 'day', label: 'По дням', g1: 'День', g2: '', g3: '', sortCol: 'group' as keyof ReportRow, sortDir: 'asc' as const },
  { id: 'hour', label: 'По часам', g1: 'Час', g2: '', g3: '', sortCol: 'group' as keyof ReportRow, sortDir: 'asc' as const },
  { id: 'country', label: 'По странам', g1: 'Страна', g2: '', g3: '', sortCol: 'clicks' as keyof ReportRow, sortDir: 'desc' as const },
  { id: 'sub1', label: 'По Sub ID 1', g1: 'Sub ID 1', g2: '', g3: '', sortCol: 'clicks' as keyof ReportRow, sortDir: 'desc' as const },
  { id: 'offer', label: 'По офферам', g1: 'Оффер', g2: '', g3: '', sortCol: 'clicks' as keyof ReportRow, sortDir: 'desc' as const },
  { id: 'campaign', label: 'По кампаниям', g1: 'Кампания', g2: '', g3: '', sortCol: 'clicks' as keyof ReportRow, sortDir: 'desc' as const },
]

export function ReportsPage({
  dateRange,
  dictionaries = {},
  campaigns = [],
  offers = [],
  landings = [],
  sources = [],
  domains = [],
}: ReportsPageProps) {
  const [reportRange, setReportRange] = useState<DateRange>(dateRange)
  const [g1, setG1] = useState('Кампания')
  const [g2, setG2] = useState('Sub ID 1')
  const [g3, setG3] = useState('')
  const [showChart, setShowChart] = useState(false)

  const getFieldOptions = (field: string): SelectOption[] => {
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
      case 'Тип соединения':
        return dictionaries.connection_type ?? []
      case 'Провайдер / ISP':
        return dictionaries.isp ?? []
      case 'Мобильный оператор':
        return dictionaries.operator ?? []
      case 'Кампания':
        return campaigns.map((c) => ({ value: c.name, label: c.name }))
      case 'Поток':
        return Array.from(
          new Set(campaigns.flatMap((c) => c.streams.map((s) => s.name)).filter(Boolean)),
        ).map((name) => ({ value: name, label: name }))
      case 'Оффер':
        return offers.map((o) => ({ value: o.name, label: o.name }))
      case 'Лендинг':
        return landings.map((l) => ({ value: l.name, label: l.name }))
      case 'Источник':
        return Array.from(new Set(sources)).map((s) => ({ value: s, label: s }))
      case 'Домен':
        return Array.from(new Set(domains)).map((d) => ({ value: d, label: d }))
      case 'Вердикт':
        return [
          { value: 'allowed', label: 'Пропущен (allowed)' },
          { value: 'bot', label: 'Бот (bot)' },
          { value: 'proxy', label: 'Прокси / VPN (proxy)' },
          { value: 'blocked', label: 'Клоака / Блок (blocked)' },
        ]
      default:
        return []
    }
  }
  const [filters, setFilters] = useState<ReportFilterRow[]>(() => {
    try {
      const raw = sessionStorage.getItem('traxio_report_drill')
      if (raw) {
        sessionStorage.removeItem('traxio_report_drill')
        const parsed = JSON.parse(raw) as { field?: string; value?: string }
        if (parsed.field && parsed.value) {
          return [{ id: `drill-${Date.now()}`, field: parsed.field, op: 'eq', value: parsed.value }]
        }
      }
    } catch {
      // ignore
    }
    return []
  })
  const [rows, setRows] = useState<ReportRow[]>([])
  const [queryMs, setQueryMs] = useState(0)
  const [loading, setLoading] = useState(false)
  const [sortCol, setSortCol] = useState<keyof ReportRow>('clicks')
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')
  const [colsOpen, setColsOpen] = useState(false)
  const [selectedCols, setSelectedCols] = useTableColumns('reports', DEFAULT_REPORT_COLS)
  const reportColWidths = useColumnWidths('traxio_colw_reports', { group: 260 })
  const [presets, setPresets] = useState<SavedReportPreset[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_REPORTS_KEY)
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  })
  const [savingPreset, setSavingPreset] = useState(false)
  const [presetName, setPresetName] = useState('')
  const [activePresetId, setActivePresetId] = useState<string | null>(null)

  useEffect(() => {
    api
      .getPreference<SavedReportPreset[]>(SAVED_REPORTS_KEY)
      .then((list) => {
        if (Array.isArray(list)) {
          setPresets(list)
          try {
            localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify(list))
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {})
  }, [])

  const persistPresets = (next: SavedReportPreset[]) => {
    setPresets(next)
    try {
      localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
    api.savePreference(SAVED_REPORTS_KEY, next).catch(() => {})
  }

  const handleSavePreset = () => {
    const clean = presetName.trim()
    if (!clean) return
    const nextPreset: SavedReportPreset = {
      id: `rep-${Date.now()}`,
      name: clean,
      g1,
      g2,
      g3,
      filters: filters.map((f) => ({ ...f })),
      selectedCols,
      sortCol,
      sortDir,
    }
    persistPresets([nextPreset, ...presets.filter((p) => p.name.toLowerCase() !== clean.toLowerCase())])
    setActivePresetId(nextPreset.id)
    setPresetName('')
    setSavingPreset(false)
  }

  const handleApplyPreset = (p: SavedReportPreset) => {
    setActivePresetId(p.id)
    setG1(p.g1)
    setG2(p.g2)
    setG3(p.g3)
    const nextFilters = (p.filters || []).map((f, idx) => ({ ...f, id: f.id || `pf-${Date.now()}-${idx}` }))
    setFilters(nextFilters)
    if (Array.isArray(p.selectedCols) && p.selectedCols.length > 0) setSelectedCols(p.selectedCols)
    if (p.sortCol) setSortCol(p.sortCol)
    if (p.sortDir) setSortDir(p.sortDir)
    setLoading(true)
    api
      .queryReport({
        g1: p.g1,
        g2: p.g2,
        g3: p.g3,
        from: reportRange.from,
        to: reportRange.to,
        filters: nextFilters
          .filter((f) => f.value.trim() !== '' || f.field === 'Бот' || f.field === 'Прокси / VPN')
          .map(({ field, op, value }) => ({ field, op, value })),
      })
      .then((res) => {
        setRows(Array.isArray(res.rows) ? res.rows : [])
        setQueryMs(res.queryMs ?? 0)
      })
      .catch(() => setRows([]))
      .finally(() => setLoading(false))
  }

  const handleDeletePreset = (id: string) => {
    persistPresets(presets.filter((p) => p.id !== id))
    if (activePresetId === id) setActivePresetId(null)
  }

  const colMap = new Map(REPORT_COLUMNS.map((c) => [c.id, c]))

  const toggleSort = (col: keyof ReportRow) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortCol(col)
      setSortDir(col === 'group' ? 'asc' : 'desc')
    }
  }

  const compareGroups = (a: string, b: string) => {
    if (g1 === 'День недели' && !g2 && !g3) {
      const ia = WEEKDAY_ORDER.indexOf(a)
      const ib = WEEKDAY_ORDER.indexOf(b)
      if (ia !== -1 && ib !== -1) return ia - ib
    }
    return a.localeCompare(b, 'ru')
  }

  const sortedRows = [...rows].sort((a, b) => {
    if (sortCol === 'group') {
      return sortDir === 'asc' ? compareGroups(a.group, b.group) : compareGroups(b.group, a.group)
    }
    if (sortCol === 'ratio') {
      const ra = a.leads > 0 ? a.clicks / a.leads : Number.POSITIVE_INFINITY
      const rb = b.leads > 0 ? b.clicks / b.leads : Number.POSITIVE_INFINITY
      if (ra === rb) return 0
      return sortDir === 'asc' ? ra - rb : rb - ra
    }
    if (sortCol === 'epu') {
      const ea = a.epu ?? (a.unique > 0 ? a.revenue / a.unique : 0)
      const eb = b.epu ?? (b.unique > 0 ? b.revenue / b.unique : 0)
      return sortDir === 'asc' ? ea - eb : eb - ea
    }
    return sortDir === 'asc'
      ? Number(a[sortCol] ?? 0) - Number(b[sortCol] ?? 0)
      : Number(b[sortCol] ?? 0) - Number(a[sortCol] ?? 0)
  })

  const chartData =
    TIME_GROUP_FIELDS.includes(g1) && !g2 && !g3
      ? [...rows].sort((a, b) => compareGroups(a.group, b.group)).slice(0, 62)
      : sortedRows.slice(0, 31)

  const runReport = (overrideFilters?: ReportFilterRow[]) => {
    const activeFilters = (overrideFilters ?? filters)
      .filter((f) => f.value.trim() !== '' || f.field === 'Бот' || f.field === 'Прокси / VPN')
      .map(({ field, op, value }) => ({ field, op, value }))
    setLoading(true)
    api
      .queryReport({ g1, g2, g3, from: reportRange.from, to: reportRange.to, filters: activeFilters })
      .then((res) => {
        setRows(Array.isArray(res.rows) ? res.rows : [])
        setQueryMs(res.queryMs ?? 0)
      })
      .catch(() => setRows([]))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    runReport()
  }, [reportRange.from, reportRange.to])

  useEffect(() => {
    const onDrill = (e: Event) => {
      const detail = (e as CustomEvent).detail as { target?: string; field?: string; value?: string } | undefined
      if (detail?.target === 'reports' && detail.field && detail.value) {
        try {
          sessionStorage.removeItem('traxio_report_drill')
        } catch {
          // ignore
        }
        const nextFilters: ReportFilterRow[] = [
          { id: `drill-${Date.now()}`, field: detail.field, op: 'eq', value: detail.value },
        ]
        setFilters(nextFilters)
        runReport(nextFilters)
      }
    }
    window.addEventListener('traxio:drilldown', onDrill)
    return () => window.removeEventListener('traxio:drilldown', onDrill)
  }, [g1, g2, g3, reportRange.from, reportRange.to])

  const addFilter = () => {
    setFilters((prev) => [
      ...prev,
      { id: `rf-${Date.now()}`, field: 'Sub ID 1', op: 'eq', value: '' },
    ])
  }

  const activeGroupsLabel = [g1, g2, g3].filter(Boolean).join(' → ') || 'Кампания'

  const totals = rows.reduce(
    (acc, r) => ({
      clicks: acc.clicks + (r.clicks || 0),
      unique: acc.unique + (r.unique || 0),
      bots: acc.bots + (r.bots || 0),
      proxies: acc.proxies + (r.proxies || 0),
      leads: acc.leads + (r.leads || 0),
      cost: acc.cost + (r.cost || 0),
      revenue: acc.revenue + (r.revenue || 0),
    }),
    { clicks: 0, unique: 0, bots: 0, proxies: 0, leads: 0, cost: 0, revenue: 0 },
  )
  const totalProfit = totals.revenue - totals.cost
  const totalSummary: ReportRow = {
    group: 'Итого',
    clicks: totals.clicks,
    unique: totals.unique,
    bots: totals.bots,
    botsPercent: totals.clicks > 0 ? (totals.bots / totals.clicks) * 100 : 0,
    proxies: totals.proxies,
    lpCtr: 0,
    leads: totals.leads,
    cr: totals.clicks > 0 ? (totals.leads / totals.clicks) * 100 : 0,
    ucr: totals.unique > 0 ? (totals.leads / totals.unique) * 100 : 0,
    epu: totals.unique > 0 ? totals.revenue / totals.unique : 0,
    epc: totals.clicks > 0 ? totals.revenue / totals.clicks : 0,
    ecpm: totals.clicks > 0 ? (totals.revenue / totals.clicks) * 1000 : 0,
    cost: totals.cost,
    revenue: totals.revenue,
    profit: totalProfit,
    roi: totals.cost > 0 ? (totalProfit / totals.cost) * 100 : 0,
  }

  const formatRatio = (clicks: number, leads: number) => {
    if (!clicks && !leads) return '0:0'
    if (!leads) return '1:∞'
    return `1:${Math.max(1, Math.round(clicks / leads))}`
  }

  const formatCell = (colId: string, r: ReportRow) => {
    switch (colId) {
      case 'clicks':
        return { text: (r.clicks || 0).toLocaleString('ru-RU'), cls: 'text-white' }
      case 'unique':
        return { text: (r.unique || 0).toLocaleString('ru-RU'), cls: 'text-slate-300' }
      case 'bots':
        return { text: (r.bots || 0).toLocaleString('ru-RU'), cls: (r.bots || 0) > 0 ? 'text-[#F59E0B]' : 'text-slate-400' }
      case 'botsPercent':
        return { text: `${(r.botsPercent || 0).toFixed(1)}%`, cls: 'text-[#F59E0B]' }
      case 'proxies':
        return { text: (r.proxies || 0).toLocaleString('ru-RU'), cls: (r.proxies || 0) > 0 ? 'text-[#FBBF24]' : 'text-slate-400' }
      case 'leads':
        return { text: (r.leads || 0).toLocaleString('ru-RU'), cls: 'text-white' }
      case 'ratio':
        return { text: formatRatio(r.clicks || 0, r.leads || 0), cls: (r.leads || 0) > 0 ? 'text-[#34D399]' : 'text-slate-400' }
      case 'cr':
        return { text: `${(r.cr || 0).toFixed(2)}%`, cls: 'text-slate-300' }
      case 'ucr':
        return { text: `${(r.ucr || 0).toFixed(2)}%`, cls: 'text-slate-300' }
      case 'epu': {
        const epu = r.epu ?? (r.unique > 0 ? r.revenue / r.unique : 0)
        return { text: `$${epu.toFixed(4)}`, cls: 'text-slate-300' }
      }
      case 'epc':
        return { text: `$${(r.epc || 0).toFixed(4)}`, cls: 'text-slate-300' }
      case 'ecpm':
        return { text: `$${(r.ecpm || 0).toFixed(2)}`, cls: 'text-[#60A5FA]' }
      case 'cost':
        return { text: `$${(r.cost || 0).toFixed(2)}`, cls: 'text-slate-300' }
      case 'revenue':
        return { text: `$${(r.revenue || 0).toFixed(2)}`, cls: 'text-white' }
      case 'profit':
        return {
          text: `${(r.profit || 0) >= 0 ? '+' : '-'}$${Math.abs(r.profit || 0).toFixed(2)}`,
          cls: (r.profit || 0) >= 0 ? 'text-[#10B981] font-semibold' : 'text-[#F43F5E] font-semibold',
        }
      case 'roi':
        return {
          text: `${(r.roi || 0) >= 0 ? '+' : ''}${(r.roi || 0).toFixed(1)}%`,
          cls: (r.roi || 0) >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]',
        }
      default:
        return { text: '—', cls: 'text-slate-400' }
    }
  }

  const exportCsv = () => {
    const header = [activeGroupsLabel, ...selectedCols.map((id) => colMap.get(id)?.label ?? id)]
    const lines = [
      header.map((h) => `"${h.replace(/"/g, '""')}"`).join(','),
      ...sortedRows.map((r) =>
        [
          `"${r.group.replace(/__unknown__/g, 'Неизвестный').replace(/"/g, '""')}"`,
          ...selectedCols.map((id) => `"${formatCell(id, r).text.replace(/"/g, '""')}"`),
        ].join(','),
      ),
    ]
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `traxio-report-${reportRange.from}_${reportRange.to}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      {/* Quick Report Tabs + Date Range Picker */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_REPORT_TABS.map((tab) => {
            const active = g1 === tab.g1 && !g2 && !g3
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setG1(tab.g1)
                  setG2(tab.g2)
                  setG3(tab.g3)
                  setSortCol(tab.sortCol)
                  setSortDir(tab.sortDir)
                  setActivePresetId(null)
                  setLoading(true)
                  const activeFilters = filters
                    .filter((f) => f.value.trim() !== '' || f.field === 'Бот' || f.field === 'Прокси / VPN')
                    .map((f) => ({ field: f.field, op: f.op, value: f.value }))
                  api
                    .queryReport({
                      g1: tab.g1,
                      g2: tab.g2,
                      g3: tab.g3,
                      from: reportRange.from,
                      to: reportRange.to,
                      filters: activeFilters,
                    })
                    .then((res) => {
                      setRows(Array.isArray(res.rows) ? res.rows : [])
                      setQueryMs(res.queryMs ?? 0)
                    })
                    .catch(() => {})
                    .finally(() => setLoading(false))
                }}
                className={`h-8.5 px-3 rounded-lg border text-[12.5px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-[#60A5FA]'
                    : 'bg-[#111622] border-[#1E2638] text-slate-300 hover:border-[#2C3752] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
        <DateRangePicker value={reportRange} onChange={setReportRange} />
      </div>

      {/* Saved Report Presets bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#111622] border border-[#1E2638] rounded-xl px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-slate-400 mr-1">
            <Bookmark className="w-3.5 h-3.5 text-[#60A5FA]" />
            Сохранённые:
          </span>
          {presets.length === 0 ? (
            <span className="text-[12px] text-slate-500">Нет сохранённых пресетов</span>
          ) : (
            presets.map((p) => (
              <span
                key={p.id}
                className={`inline-flex items-center gap-1 rounded-lg border text-[12px] transition-colors ${
                  activePresetId === p.id
                    ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-[#93C5FD]'
                    : 'bg-[#0D121D] border-[#1E2638] text-slate-300 hover:border-[#2C3752]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleApplyPreset(p)}
                  className="px-2.5 py-1 text-left cursor-pointer hover:text-white"
                  title={[p.g1, p.g2, p.g3].filter(Boolean).join(' → ')}
                >
                  {p.name}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePreset(p.id)}
                  title="Удалить пресет"
                  className="pr-1.5 py-1 text-slate-500 hover:text-[#F43F5E] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {savingPreset ? (
            <div className="flex items-center gap-1.5">
              <input
                autoFocus
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSavePreset()
                  if (e.key === 'Escape') {
                    setSavingPreset(false)
                    setPresetName('')
                  }
                }}
                placeholder="Название пресета..."
                className="h-7.5 w-44 px-2.5 rounded-lg bg-[#0D121D] border border-[#3B82F6]/60 text-[12px] text-white placeholder-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSavePreset}
                disabled={!presetName.trim()}
                className="h-7.5 px-2.5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 text-white text-[12px] font-medium cursor-pointer"
              >
                ОК
              </button>
              <button
                type="button"
                onClick={() => {
                  setSavingPreset(false)
                  setPresetName('')
                }}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setPresetName([g1, g2, g3].filter(Boolean).join(' + '))
                setSavingPreset(true)
              }}
              className="inline-flex items-center gap-1.5 h-7.5 px-2.5 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12px] text-[#60A5FA] hover:text-white transition-colors cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Сохранить отчёт</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-[#111622] border border-[#1E2638] rounded-xl p-4 space-y-4">
        {/* Groupings + Actions */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3 flex-1 min-w-0">
            <div className="space-y-1 w-full sm:w-44">
              <label className="flex items-center gap-1 text-[11.5px] text-slate-400">
                <Layers className="w-3 h-3 text-slate-500" />
                Группировка 1
              </label>
              <CustomSelect
                searchable
                value={g1}
                options={GROUP_OPTIONS}
                onChange={(val) => {
                  setG1(val)
                  if (g2 === val) setG2('')
                  if (g3 === val) setG3('')
                }}
              />
            </div>
            <div className="space-y-1 w-full sm:w-44">
              <label className="flex items-center gap-1 text-[11.5px] text-slate-400">
                <Layers className="w-3 h-3 text-slate-500" />
                Группировка 2
              </label>
              <CustomSelect
                searchable
                value={g2}
                options={OPTIONAL_GROUP_OPTIONS.filter((o) => !o.value || o.value !== g1)}
                onChange={(val) => {
                  setG2(val)
                  if (val && g3 === val) setG3('')
                }}
              />
            </div>
            <div className="space-y-1 w-full sm:w-44">
              <label className="flex items-center gap-1 text-[11.5px] text-slate-400">
                <Layers className="w-3 h-3 text-slate-500" />
                Группировка 3
              </label>
              <CustomSelect
                searchable
                value={g3}
                options={OPTIONAL_GROUP_OPTIONS.filter((o) => !o.value || (o.value !== g1 && o.value !== g2))}
                onChange={setG3}
              />
            </div>

            <button
              type="button"
              onClick={() => runReport()}
              disabled={loading}
              className="inline-flex items-center justify-center gap-1.5 h-9.5 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium leading-none transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span className="leading-none">{loading ? 'Загрузка...' : 'Построить'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-mono text-slate-500 mr-1">
              ClickHouse: <span className="text-[#10B981]">{queryMs} мс</span>
            </span>
            <Tooltip content="Показать или скрыть график по текущему отчёту">
              <button
                type="button"
                onClick={() => setShowChart((v) => !v)}
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-[12.5px] transition-colors cursor-pointer ${
                  showChart
                    ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-[#60A5FA]'
                    : 'bg-[#0D121D] border-[#1E2638] hover:border-[#3B82F6]/60 text-slate-300 hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>График</span>
              </button>
            </Tooltip>
            <button
              type="button"
              onClick={addFilter}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] text-[#60A5FA] transition-colors cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Фильтр</span>
            </button>
            <button
              type="button"
              onClick={() => setColsOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span className="hidden sm:inline">Колонки</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#2C3752] disabled:opacity-40 text-[12.5px] text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Dynamic Report Filters (Keitaro-style) */}
        {filters.length > 0 && (
          <div className="pt-3 border-t border-[#1E2638] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-400">
                Фильтры отчёта ({filters.length})
              </span>
              <button
                type="button"
                onClick={addFilter}
                className="inline-flex items-center gap-1 text-[12px] text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить условие
              </button>
            </div>
            <div className="space-y-2">
              {filters.map((f) => {
                const isBool = f.field === 'Бот' || f.field === 'Прокси / VPN'
                return (
                  <div
                    key={f.id}
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[200px_165px_1fr_36px] gap-2 items-center p-2.5 rounded-xl bg-[#0D121D] border border-[#1E2638]"
                  >
                    <CustomSelect
                      searchable
                      value={f.field}
                      options={FILTER_FIELD_OPTIONS}
                      onChange={(field) =>
                        setFilters((prev) =>
                          prev.map((x) =>
                            x.id === f.id
                              ? {
                                  ...x,
                                  field,
                                  value: field === 'Бот' || field === 'Прокси / VPN' ? 'Да' : x.value,
                                }
                              : x,
                          ),
                        )
                      }
                    />
                    <CustomSelect
                      value={f.op}
                      options={isBool ? OP_OPTIONS.slice(0, 2) : OP_OPTIONS}
                      onChange={(op) =>
                        setFilters((prev) =>
                          prev.map((x) => (x.id === f.id ? { ...x, op: op as ReportFilterRow['op'] } : x)),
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
                        onChange={(value) =>
                          setFilters((prev) => prev.map((x) => (x.id === f.id ? { ...x, value } : x)))
                        }
                      />
                    ) : getFieldOptions(f.field).length > 0 || f.field === 'Регион' || f.field === 'Город' || f.field === 'Модель телефона' ? (
                      <HybridCombobox
                        value={f.value}
                        options={getFieldOptions(f.field)}
                        onChange={(value) =>
                          setFilters((prev) => prev.map((x) => (x.id === f.id ? { ...x, value } : x)))
                        }
                        onEnter={() => runReport()}
                        onAsyncSearch={
                          f.field === 'Регион' || f.field === 'Город'
                            ? async (q) => {
                                const res = await api.searchGeoDictionary(
                                  f.field === 'Регион' ? 'region' : 'city',
                                  q,
                                )
                                return res.items || []
                              }
                            : f.field === 'Модель телефона'
                              ? async (q) => {
                                  const res = await api.searchDeviceDictionary(q)
                                  return res.items || []
                                }
                              : undefined
                        }
                        placeholder={
                          f.field === 'Регион' || f.field === 'Город'
                            ? 'Поиск по всем странам (RU / EN)...'
                            : 'Выберите из списка или введите своё...'
                        }
                      />
                    ) : (
                      <input
                        value={f.value}
                        onChange={(e) =>
                          setFilters((prev) =>
                            prev.map((x) => (x.id === f.id ? { ...x, value: e.target.value } : x)),
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') runReport()
                        }}
                        placeholder="Значение (напр. US, vvideo, Dating LP)..."
                        className="w-full min-w-0 h-9.5 px-3 rounded-lg bg-[#0A0D14] border border-[#1E2638] focus:border-[#3B82F6] text-[12.5px] text-white placeholder-slate-500 focus:outline-none"
                      />
                    )}
                    <button
                      type="button"
                      aria-label="Удалить фильтр"
                      onClick={() => {
                        const next = filters.filter((x) => x.id !== f.id)
                        setFilters(next)
                        runReport(next)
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
      </div>

      {/* Optional Report Chart */}
      {showChart && sortedRows.length > 0 && (
        <div className="bg-[#111622] border border-[#1E2638] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-white">
              График: {activeGroupsLabel} ({reportRange.from} — {reportRange.to})
            </span>
            <span className="text-[11.5px] text-slate-500">Точек: {chartData.length}</span>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2638" vertical={false} />
                <XAxis
                  dataKey="group"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={{ stroke: '#1E2638' }}
                  tickLine={false}
                  tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 14)}…` : v)}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: '#34D399', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `$${v}`}
                />
                <ReTooltip
                  contentStyle={{
                    backgroundColor: '#0D111A',
                    border: '1px solid #2C3752',
                    borderRadius: 10,
                    fontSize: 12,
                    color: '#F1F5F9',
                  }}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="clicks"
                  name="Клики"
                  stroke="#3B82F6"
                  fill="#3B82F6"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Bar
                  yAxisId="left"
                  dataKey="leads"
                  name="Конверсии"
                  fill="#10B981"
                  radius={[4, 4, 0, 0]}
                  barSize={14}
                />
                <Area
                  yAxisId="right"
                  type="monotone"
                  dataKey="revenue"
                  name="Доход ($)"
                  stroke="#34D399"
                  fill="none"
                  strokeWidth={2}
                  strokeDasharray="4 2"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Report Table */}
      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                <th
                  onClick={() => toggleSort('group')}
                  style={{ width: `${reportColWidths.getWidth('group', 260)}px`, maxWidth: `${reportColWidths.getWidth('group', 260)}px` }}
                  className={`sticky left-0 z-10 overflow-hidden bg-[#0E131F] border-r border-[#1E2638]/70 py-3 px-4 text-left whitespace-nowrap cursor-pointer select-none transition-colors ${
                    sortCol === 'group' ? 'text-white' : 'hover:text-slate-200'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 max-w-full">
                    <TableHeaderLabel label={activeGroupsLabel} />
                    {sortCol === 'group' &&
                      (sortDir === 'desc' ? (
                        <ArrowDown className="w-3 h-3 text-[#60A5FA] shrink-0" />
                      ) : (
                        <ArrowUp className="w-3 h-3 text-[#60A5FA] shrink-0" />
                      ))}
                  </span>
                  <ColumnResizeHandle
                    colId="group"
                    currentWidth={reportColWidths.getWidth('group', 260)}
                    onResize={reportColWidths.setWidth}
                    onReset={reportColWidths.resetWidth}
                  />
                </th>
                {selectedCols.map((colId) => {
                  const col = colMap.get(colId)
                  if (!col) return null
                  const isSorted = sortCol === colId
                  const cw = reportColWidths.getWidth(colId)
                  return (
                    <th
                      key={colId}
                      onClick={() => toggleSort(colId as keyof ReportRow)}
                      style={cw ? { width: `${cw}px`, maxWidth: `${cw}px` } : undefined}
                      className={`relative overflow-hidden py-3 px-3 text-right whitespace-nowrap cursor-pointer select-none transition-colors ${
                        isSorted ? 'text-white' : 'hover:text-slate-200'
                      }`}
                    >
                      <span className="inline-flex items-center justify-end gap-1 max-w-full">
                        <TableHeaderLabel label={col.label} />
                        {isSorted &&
                          (sortDir === 'desc' ? (
                            <ArrowDown className="w-3 h-3 text-[#60A5FA] shrink-0" />
                          ) : (
                            <ArrowUp className="w-3 h-3 text-[#60A5FA] shrink-0" />
                          ))}
                      </span>
                      <ColumnResizeHandle
                        colId={colId}
                        currentWidth={cw}
                        onResize={reportColWidths.setWidth}
                        onReset={reportColWidths.resetWidth}
                      />
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/70 text-[12.5px] font-mono tabular-nums">
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={selectedCols.length + 1} className="py-10 text-center font-sans text-[13px] text-slate-500">
                    Нет данных за выбранный период и фильтры
                  </td>
                </tr>
              ) : (
                <>
                  {sortedRows.map((r) => {
                    const groupText = (() => {
                      const activeGroups = [g1, g2, g3].filter((g) => g && g !== 'Нет')
                      const parts = r.group.split(' → ')
                      if (activeGroups.length === parts.length && activeGroups.includes('Язык')) {
                        return parts
                          .map((p, i) =>
                            activeGroups[i] === 'Язык'
                              ? formatLanguageName(p)
                              : p.replace(/__unknown__/g, 'Неизвестный'),
                          )
                          .join(' → ')
                      }
                      return r.group.replace(/__unknown__/g, 'Неизвестный')
                    })()
                    const groupW = reportColWidths.getWidth('group', 260) ?? 260
                    return (
                    <tr key={r.group} className="hover:bg-[#161C2C]/70 transition-colors group">
                      <td
                        style={{ maxWidth: `${groupW}px` }}
                        className="sticky left-0 z-10 bg-[#111622] group-hover:bg-[#161C2C] border-r border-[#1E2638]/70 py-3 px-4 font-sans font-medium text-slate-200 whitespace-nowrap transition-colors"
                      >
                        {g1 === 'Страна' && !g2 && !g3 ? (
                          <CountryBadge code={r.group} />
                        ) : (
                          <TruncatedCell text={groupText} maxWidth={Math.max(80, groupW - 32)} />
                        )}
                      </td>
                      {selectedCols.map((colId) => {
                        const cell = formatCell(colId, r)
                        const cw = reportColWidths.getWidth(colId)
                        return (
                          <td
                            key={colId}
                            style={cw ? { width: `${cw}px`, maxWidth: `${cw}px` } : undefined}
                            className={`py-3 px-3 text-right whitespace-nowrap overflow-hidden text-ellipsis ${cell.cls}`}
                          >
                            {cell.text}
                          </td>
                        )
                      })}
                    </tr>
                    )
                  })}
                  {/* Totals Summary Row */}
                  <tr className="bg-[#0D111A]/90 border-t-2 border-[#2C3752] font-semibold">
                    <td className="sticky left-0 z-10 bg-[#0D111A] border-r border-[#1E2638]/70 py-3 px-4 font-sans text-white whitespace-nowrap">
                      Итого ({sortedRows.length})
                    </td>
                    {selectedCols.map((colId) => {
                      const cell = formatCell(colId, totalSummary)
                      return (
                        <td key={colId} className={`py-3 px-3 text-right whitespace-nowrap ${cell.cls}`}>
                          {cell.text}
                        </td>
                      )
                    })}
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ColumnsSelectorModal
        open={colsOpen}
        title="Выбор колонок — Отчёты"
        allColumns={REPORT_COLUMNS}
        selectedIds={selectedCols}
        defaultIds={DEFAULT_REPORT_COLS}
        onClose={() => setColsOpen(false)}
        onApply={setSelectedCols}
      />
    </div>
  )
}
