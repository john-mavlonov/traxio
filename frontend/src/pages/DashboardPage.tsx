import { useEffect, useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { Sliders, Megaphone, ShieldCheck, ShieldAlert, ArrowUpRight, RefreshCw, ArrowUp, ArrowDown } from 'lucide-react'
import type { Campaign, ClickLogEntry } from '../types/traxio'
import {
  ALL_METRICS_OPTIONS,
  DEFAULT_FUNNEL_METRICS,
  RECENT_CLICKS_COLUMNS_OPTIONS,
  TOP_ENTITIES_OPTIONS,
  type DashboardPreferences,
  type TopBlockRow,
} from '../data/dashboardCatalog'
import { CustomSelect } from '../components/ui/CustomSelect'
import { DateRangePicker, type DateRange } from '../components/ui/DateRangePicker'
import { DashboardPreferencesModal } from '../components/DashboardPreferencesModal'
import { ClickDetailsModal } from '../components/ClickDetailsModal'
import { CopyableText } from '../components/ui/CopyableText'
import { TruncatedCell, TableHeaderLabel } from '../components/ui/TruncatedCell'
import { ColumnResizeHandle, useColumnWidths } from '../hooks/useColumnWidths'
import {
  BrowserIcon,
  ConnectionIcon,
  CountryBadge,
  DeviceIcon,
  OSIcon,
  XRWIcon,
  DestinationBadge,
} from '../components/ui/MetaIcons'
import { Tooltip as UiTooltip } from '../components/ui/Tooltip'
import { api } from '../api/client'
import { formatLanguageName } from '../utils/languageNames'

interface DashboardPageProps {
  campaigns: Campaign[]
  dateRange: DateRange
  onDateRangeChange: (next: DateRange) => void
  preferences: DashboardPreferences
  onPreferencesChange: (next: DashboardPreferences) => void
  onOpenCampaign: (campaignId: string) => void
  onOpenLogs: () => void
}

interface LiveDashboardData {
  summary: {
    clicks: number
    unique: number
    uniqueStream: number
    uniqueGlobal: number
    bots: number
    proxies: number
    emptyReferrers: number
    lpViews: number
    lpClicks: number
    conversions: number
    leads: number
    sales: number
    deposits: number
    registrations: number
    rejected: number
    trash: number
    cost: number
    revenue: number
    revenueAll: number
    profit: number
    roi: number
  }
  prevSummary?: LiveDashboardData['summary'] | null
  chartMode?: 'hourly' | 'daily'
  chart24h: {
    hour: string
    clicks: number
    unique?: number
    bots: number
    proxies?: number
    conversions?: number
    leads?: number
    cost?: number
    revenue?: number
    profit?: number
  }[]
  topBlocks: Record<string, TopBlockRow[]>
  recentClicks: ClickLogEntry[]
}

type ChartSeriesKey = 'clicks' | 'unique' | 'bots' | 'proxies' | 'conversions' | 'revenue' | 'cost' | 'profit'

const CHART_SERIES_META: {
  key: ChartSeriesKey
  label: string
  color: string
  axis: 'left' | 'right'
  kind: 'area' | 'line' | 'bar' | 'dashed'
}[] = [
  { key: 'clicks', label: 'Клики', color: '#3B82F6', axis: 'left', kind: 'area' },
  { key: 'unique', label: 'Уники', color: '#818CF8', axis: 'left', kind: 'line' },
  { key: 'bots', label: 'Боты', color: '#F59E0B', axis: 'left', kind: 'bar' },
  { key: 'proxies', label: 'Прокси / VPN', color: '#F97316', axis: 'left', kind: 'bar' },
  { key: 'conversions', label: 'Конверсии', color: '#10B981', axis: 'left', kind: 'bar' },
  { key: 'revenue', label: 'Доход ($)', color: '#34D399', axis: 'right', kind: 'line' },
  { key: 'cost', label: 'Расход ($)', color: '#F43F5E', axis: 'right', kind: 'dashed' },
  { key: 'profit', label: 'Профит ($)', color: '#22D3EE', axis: 'right', kind: 'line' },
]

const CHART_SERIES_STORAGE_KEY = 'traxio_chart_series_v1'
const DEFAULT_CHART_SERIES: ChartSeriesKey[] = ['clicks', 'unique', 'bots', 'conversions', 'revenue']

const EMPTY_DASHBOARD: LiveDashboardData = {
  summary: {
    clicks: 0,
    unique: 0,
    uniqueStream: 0,
    uniqueGlobal: 0,
    bots: 0,
    proxies: 0,
    emptyReferrers: 0,
    lpViews: 0,
    lpClicks: 0,
    conversions: 0,
    leads: 0,
    sales: 0,
    deposits: 0,
    registrations: 0,
    rejected: 0,
    trash: 0,
    cost: 0,
    revenue: 0,
    revenueAll: 0,
    profit: 0,
    roi: 0,
  },
  chart24h: Array.from({ length: 24 }, (_, h) => ({
    hour: `${String(h).padStart(2, '0')}:00`,
    clicks: 0,
    bots: 0,
    leads: 0,
  })),
  topBlocks: {},
  recentClicks: [],
}

function fmtInt(n: number) {
  return Math.round(n).toLocaleString('ru-RU')
}

function fmtMoney(n: number, signed = false) {
  const abs = Math.abs(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 })
  if (signed) return `${n >= 0 ? '+' : '-'}$${abs}`
  return `$${abs}`
}

function computeMetricValue(
  key: string,
  base: {
    clicks: number
    unique: number
    uniqueStream?: number
    uniqueGlobal?: number
    bots: number
    proxies?: number
    emptyReferrers?: number
    lpViews?: number
    lpClicks?: number
    conversions: number
    leads?: number
    sales?: number
    deposits?: number
    registrations?: number
    rejected?: number
    trash?: number
    cost: number
    revenue: number
    revenueAll?: number
    profit: number
    roi: number
  },
): { text: string; tone?: 'green' | 'red' | 'amber' | 'default' } {
  const { clicks, unique, bots, conversions, cost, revenue, profit, roi } = base
  const safeClicks = Math.max(clicks, 1)
  const safeUnique = Math.max(unique, 1)
  const safeConv = Math.max(conversions, 1)
  const leads = base.leads ?? 0
  const sales = base.sales ?? 0
  const deposits = base.deposits ?? 0
  const regs = base.registrations ?? 0
  const rejected = base.rejected ?? 0
  const trash = base.trash ?? 0
  const revAll = base.revenueAll ?? revenue
  const lpViews = base.lpViews ?? 0
  const lpClicks = base.lpClicks ?? 0

  switch (key) {
    case 'clicks':
      return { text: fmtInt(clicks) }
    case 'visitors':
      return { text: fmtInt(base.uniqueGlobal ?? unique) }
    case 'unique_clicks_campaign':
      return { text: fmtInt(unique) }
    case 'unique_clicks_flow':
      return { text: fmtInt(base.uniqueStream ?? unique) }
    case 'unique_clicks_global':
      return { text: fmtInt(base.uniqueGlobal ?? unique) }
    case 'unique_pct_campaign':
      return { text: clicks > 0 ? `${((unique / safeClicks) * 100).toFixed(1)}%` : '0%' }
    case 'unique_pct_flow':
      return { text: clicks > 0 ? `${(((base.uniqueStream ?? unique) / safeClicks) * 100).toFixed(1)}%` : '0%' }
    case 'unique_pct_global':
      return { text: clicks > 0 ? `${(((base.uniqueGlobal ?? unique) / safeClicks) * 100).toFixed(1)}%` : '0%' }
    case 'bots':
      return { text: fmtInt(bots), tone: bots > 0 ? 'amber' : 'default' }
    case 'bot_pct':
      return { text: clicks > 0 ? `${((bots / safeClicks) * 100).toFixed(1)}%` : '0%', tone: bots > 0 ? 'amber' : 'default' }
    case 'proxies':
      return { text: fmtInt(base.proxies ?? 0), tone: (base.proxies ?? 0) > 0 ? 'amber' : 'default' }
    case 'empty_referrers':
      return { text: fmtInt(base.emptyReferrers ?? 0) }
    case 'conversions':
      return { text: fmtInt(conversions) }
    case 'registrations':
      return { text: fmtInt(regs) }
    case 'leads':
      return { text: fmtInt(leads) }
    case 'sales':
      return { text: fmtInt(sales), tone: sales > 0 ? 'green' : 'default' }
    case 'deposits':
      return { text: fmtInt(deposits), tone: deposits > 0 ? 'green' : 'default' }
    case 'rejected':
      return { text: fmtInt(rejected), tone: rejected > 0 ? 'red' : 'default' }
    case 'trash':
      return { text: fmtInt(trash) }
    case 'approve_pct': {
      const confirmed = sales + deposits
      return {
        text: confirmed + rejected > 0 ? `${((confirmed / (confirmed + rejected)) * 100).toFixed(1)}%` : '0%',
        tone: confirmed > 0 ? 'green' : 'default',
      }
    }
    case 'cr':
      return { text: clicks > 0 ? `${((conversions / safeClicks) * 100).toFixed(2)}%` : '0%' }
    case 'cr_sales':
      return { text: unique > 0 ? `${((sales / safeUnique) * 100).toFixed(2)}%` : '0%' }
    case 'cr_deposits':
      return { text: unique > 0 ? `${((deposits / safeUnique) * 100).toFixed(2)}%` : '0%' }
    case 'cr_hold':
      return { text: unique > 0 ? `${((leads / safeUnique) * 100).toFixed(2)}%` : '0%' }
    case 'cr_regs':
      return { text: unique > 0 ? `${((regs / safeUnique) * 100).toFixed(2)}%` : '0%' }
    case 'ucr':
      return { text: unique > 0 ? `${((conversions / safeUnique) * 100).toFixed(2)}%` : '0%' }
    case 'cr_regs_to_deps':
      return { text: regs > 0 ? `${((deposits / regs) * 100).toFixed(1)}%` : '0%' }
    case 'lp_views':
      return { text: fmtInt(lpViews) }
    case 'lp_clicks':
      return { text: fmtInt(lpClicks) }
    case 'lp_ctr':
      return { text: lpViews > 0 ? `${((lpClicks / lpViews) * 100).toFixed(1)}%` : '0%' }
    case 'cost':
      return { text: fmtMoney(cost) }
    case 'revenue_confirmed':
      return { text: fmtMoney(revenue) }
    case 'revenue_all':
      return { text: fmtMoney(revAll) }
    case 'revenue_hold':
      return { text: fmtMoney(Math.max(revAll - revenue, 0)) }
    case 'revenue_deposit':
      return { text: fmtMoney(deposits > 0 ? revenue : 0) }
    case 'revenue_reg':
      return { text: fmtMoney(0) }
    case 'revenue_rejected':
      return { text: fmtMoney(0), tone: 'default' }
    case 'revenue_trash':
      return { text: fmtMoney(0) }
    case 'profit_confirmed':
      return { text: fmtMoney(profit, true), tone: profit > 0 ? 'green' : profit < 0 ? 'red' : 'default' }
    case 'profit_all': {
      const pAll = revAll - cost
      return { text: fmtMoney(pAll, true), tone: pAll > 0 ? 'green' : pAll < 0 ? 'red' : 'default' }
    }
    case 'roi_confirmed':
      return { text: `${roi > 0 ? '+' : ''}${roi.toFixed(1)}%`, tone: roi > 0 ? 'green' : roi < 0 ? 'red' : 'default' }
    case 'roi_all': {
      const r = cost > 0 ? ((revAll - cost) / cost) * 100 : 0
      return { text: `${r > 0 ? '+' : ''}${r.toFixed(1)}%`, tone: r > 0 ? 'green' : r < 0 ? 'red' : 'default' }
    }
    case 'cpc':
      return { text: clicks > 0 ? `$${(cost / safeClicks).toFixed(3)}` : '$0' }
    case 'ucpc':
      return { text: unique > 0 ? `$${(cost / safeUnique).toFixed(3)}` : '$0' }
    case 'ecpc':
      return { text: clicks > 0 ? `$${(cost / safeClicks).toFixed(3)}` : '$0' }
    case 'cpl':
      return { text: leads > 0 ? `$${(cost / leads).toFixed(2)}` : '$0' }
    case 'cps':
      return { text: sales > 0 ? `$${(cost / sales).toFixed(2)}` : '$0' }
    case 'cpa':
      return { text: conversions > 0 ? `$${(cost / safeConv).toFixed(2)}` : '$0' }
    case 'cpr':
      return { text: regs > 0 ? `$${(cost / regs).toFixed(2)}` : '$0' }
    case 'cpd':
      return { text: deposits > 0 ? `$${(cost / deposits).toFixed(2)}` : '$0' }
    case 'epc_confirmed':
      return { text: clicks > 0 ? `$${(revenue / safeClicks).toFixed(3)}` : '$0' }
    case 'uepc_confirmed':
      return { text: unique > 0 ? `$${(revenue / safeUnique).toFixed(3)}` : '$0' }
    case 'epc_all':
      return { text: clicks > 0 ? `$${(revAll / safeClicks).toFixed(3)}` : '$0' }
    case 'uepc_all':
      return { text: unique > 0 ? `$${(revAll / safeUnique).toFixed(3)}` : '$0' }
    case 'epc_hold':
      return { text: clicks > 0 ? `$${(Math.max(revAll - revenue, 0) / safeClicks).toFixed(3)}` : '$0' }
    case 'ecpm_confirmed':
      return { text: clicks > 0 ? `$${((revenue / safeClicks) * 1000).toFixed(2)}` : '$0' }
    case 'ecpm_all':
      return { text: clicks > 0 ? `$${((revAll / safeClicks) * 1000).toFixed(2)}` : '$0' }
    case 'ec_confirmed':
      return { text: conversions > 0 ? `$${(revenue / safeConv).toFixed(2)}` : '$0' }
    case 'ec_all':
      return { text: conversions > 0 ? `$${(revAll / safeConv).toFixed(2)}` : '$0' }
    default:
      return { text: '0' }
  }
}

export function DashboardPage({
  campaigns,
  dateRange,
  onDateRangeChange,
  preferences,
  onPreferencesChange,
  onOpenCampaign,
  onOpenLogs,
}: DashboardPageProps) {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('all')
  const [prefsOpen, setPrefsOpen] = useState(false)
  const [selectedClick, setSelectedClick] = useState<any | null>(null)
  const [data, setData] = useState<LiveDashboardData>(EMPTY_DASHBOARD)
  const [loading, setLoading] = useState(false)
  const [chartGranularity, setChartGranularity] = useState<'auto' | 'hourly' | 'daily'>('auto')
  const [activeChartSeries, setActiveChartSeries] = useState<ChartSeriesKey[]>(() => {
    try {
      const raw = localStorage.getItem(CHART_SERIES_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed) && parsed.length > 0) return parsed
      }
    } catch {
      // ignore
    }
    return DEFAULT_CHART_SERIES
  })

  const toggleChartSeries = (key: ChartSeriesKey) => {
    setActiveChartSeries((prev) => {
      const exists = prev.includes(key)
      if (exists && prev.length === 1) return prev
      const next = exists ? prev.filter((k) => k !== key) : [...prev, key]
      try {
        localStorage.setItem(CHART_SERIES_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const rangeDays = useMemo(() => {
    const f = new Date(`${dateRange.from}T00:00:00Z`).getTime()
    const t = new Date(`${dateRange.to}T00:00:00Z`).getTime()
    if (!Number.isFinite(f) || !Number.isFinite(t)) return 1
    return Math.max(1, Math.round((t - f) / 86_400_000) + 1)
  }, [dateRange.from, dateRange.to])

  const hasRightAxis = activeChartSeries.some((k) => k === 'revenue' || k === 'cost' || k === 'profit')
  const [topSorts, setTopSorts] = useState<Record<string, { key: string; dir: 'desc' | 'asc' }>>({})
  const topColWidths = useColumnWidths('traxio_colw_top_blocks', {})
  const SHORT_TOP_LABELS: Record<string, string> = {
    clicks: 'Клики',
    visitors: 'Посет.',
    unique_clicks_campaign: 'Уники',
    unique_clicks_flow: 'Ун. пот.',
    unique_clicks_global: 'Ун. глоб.',
    unique_pct_campaign: 'Ун. %',
    unique_pct_flow: 'Ун. п. %',
    unique_pct_global: 'Ун. г. %',
    bots: 'Боты',
    bot_pct: 'Боты %',
    proxies: 'Прокси',
    empty_referrers: 'Пуст. реф.',
    conversions: 'Конв.',
    registrations: 'Реги',
    leads: 'Лиды',
    sales: 'Прод.',
    deposits: 'Деп.',
    rejected: 'Откл.',
    trash: 'Трэш',
    approve_pct: 'Аппрув %',
    lp_views: 'LP просм.',
    lp_clicks: 'LP клики',
    lp_ctr: 'LP CTR',
    cost: 'Расход',
    revenue_confirmed: 'Доход',
    revenue_all: 'Дох. все',
    revenue_hold: 'Холд',
    profit_confirmed: 'Профит',
    profit_all: 'Проф. все',
    roi_confirmed: 'ROI',
    roi_all: 'ROI все',
    ecpm_confirmed: 'eCPM',
    ecpm_all: 'eCPM все',
    epc_confirmed: 'EPC',
    uepc_confirmed: 'uEPC',
  }
  const recentColWidths = useColumnWidths('traxio_colw_recent_clicks', {
    event_id: 130,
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

  const toggleTopSort = (entityKey: string, colKey: string) => {
    setTopSorts((prev) => {
      const defKey = preferences.topColumns[0] || 'clicks'
      const cur = prev[entityKey] ?? { key: defKey, dir: 'desc' as const }
      if (cur.key === colKey) {
        return { ...prev, [entityKey]: { key: colKey, dir: cur.dir === 'desc' ? 'asc' : 'desc' } }
      }
      return { ...prev, [entityKey]: { key: colKey, dir: colKey === '__name__' ? 'asc' : 'desc' } }
    })
  }

  const parseMetricNum = (text: string): number => {
    const cleaned = text.replace(/[^\d.,-]/g, '').replace(',', '.')
    const n = parseFloat(cleaned)
    return Number.isFinite(n) ? n : 0
  }

  const loadDashboard = () => {
    setLoading(true)
    api
      .getDashboard({
        campaignId: selectedCampaignId,
        from: dateRange.from,
        to: dateRange.to,
        entities: preferences.topEntities,
        granularity: chartGranularity,
      })
      .then((res) => {
        if (res && res.summary) {
          setData({
            summary: res.summary,
            prevSummary: res.prevSummary ?? null,
            chartMode: res.chartMode === 'daily' ? 'daily' : 'hourly',
            chart24h: Array.isArray(res.chart24h) && res.chart24h.length > 0 ? res.chart24h : EMPTY_DASHBOARD.chart24h,
            topBlocks: res.topBlocks ?? {},
            recentClicks: Array.isArray(res.recentClicks) ? res.recentClicks : [],
          })
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadDashboard()
  }, [selectedCampaignId, dateRange.from, dateRange.to, preferences.topEntities.join(','), chartGranularity])

  const campaignOptions = useMemo(
    () => [
      { value: 'all', label: 'Все кампании' },
      ...campaigns.map((c) => ({ value: c.id, label: c.name })),
    ],
    [campaigns],
  )

  const metricLabelMap = useMemo(() => new Map(ALL_METRICS_OPTIONS.map((m) => [m.value, m])), [])
  const entityLabelMap = useMemo(() => new Map(TOP_ENTITIES_OPTIONS.map((e) => [e.value, e.label])), [])
  const recentColLabelMap = useMemo(
    () => new Map(RECENT_CLICKS_COLUMNS_OPTIONS.map((c) => [c.value, c.label])),
    [],
  )

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#111622] border border-[#1E2638] rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <CustomSelect
            value={selectedCampaignId}
            options={campaignOptions}
            onChange={setSelectedCampaignId}
            searchable
            icon={<Megaphone className="w-3.5 h-3.5 text-[#60A5FA]" />}
            className="w-full sm:w-56"
          />

          <DateRangePicker value={dateRange} onChange={onDateRangeChange} />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <UiTooltip content="Обновить данные из ClickHouse">
            <button
              type="button"
              onClick={loadDashboard}
              className="h-9 w-9 flex items-center justify-center rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#3B82F6]/60 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#60A5FA]' : ''}`} />
            </button>
          </UiTooltip>

          <button
            type="button"
            onClick={() => setPrefsOpen(true)}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] font-medium leading-none text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span className="leading-none">Настроить метрики</span>
          </button>
        </div>
      </div>

      {/* Dynamic KPI Metrics Grid — responsive auto-fit for 320px..2560px */}
      {preferences.metrics.length > 0 && (
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {preferences.metrics.map((metricKey) => {
            const meta = metricLabelMap.get(metricKey)
            const val = computeMetricValue(metricKey, data.summary)
            const colorClass =
              val.tone === 'green'
                ? 'text-[#10B981]'
                : val.tone === 'red'
                  ? 'text-[#F43F5E]'
                  : val.tone === 'amber'
                    ? 'text-[#F59E0B]'
                    : 'text-white'

            // Compute Delta % vs previous equal-length period
            let deltaPct: number | null = null
            let prevText = ''
            if (data.prevSummary) {
              const prevMetric = computeMetricValue(metricKey, data.prevSummary)
              prevText = prevMetric.text
              const curNum = parseMetricNum(val.text)
              const prevNum = parseMetricNum(prevMetric.text)
              if (prevNum !== 0) {
                deltaPct = ((curNum - prevNum) / Math.abs(prevNum)) * 100
              } else if (curNum > 0) {
                deltaPct = 100
              } else if (curNum < 0) {
                deltaPct = -100
              }
            }
            const lowerIsBetter =
              metricKey === 'bots' ||
              metricKey === 'bot_pct' ||
              metricKey === 'proxies' ||
              metricKey === 'rejected' ||
              metricKey === 'trash' ||
              metricKey === 'cost'
            const deltaGood =
              deltaPct !== null && (lowerIsBetter ? deltaPct < 0 : deltaPct > 0)
            const deltaBad =
              deltaPct !== null && (lowerIsBetter ? deltaPct > 0 : deltaPct < 0)

            return (
              <div
                key={metricKey}
                className="bg-[#111622] border border-[#1E2638] rounded-xl p-3.5 sm:p-4 hover:border-[#2C3752] transition-colors min-w-0"
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <span className="text-[12px] text-slate-400 font-medium leading-snug line-clamp-2">
                    {meta?.label ?? metricKey}
                  </span>
                  {meta?.sublabel && (
                    <span className="hidden sm:inline text-[10px] font-mono text-slate-600 shrink-0 mt-0.5">
                      {meta.sublabel}
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2 flex-wrap">
                  <div
                    className={`text-[19px] sm:text-[23px] font-bold tracking-tight tabular-nums leading-tight break-words ${colorClass}`}
                  >
                    {val.text}
                  </div>
                  {deltaPct !== null && Math.abs(deltaPct) >= 0.5 && (
                    <UiTooltip content={`Было: ${prevText} → Стало: ${val.text} (к прошлому периоду)`}>
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10.5px] font-mono font-semibold tabular-nums ${
                          deltaGood
                            ? 'bg-[#10B981]/12 text-[#34D399]'
                            : deltaBad
                              ? 'bg-[#F43F5E]/12 text-[#FDA4AF]'
                              : 'bg-slate-500/12 text-slate-400'
                        }`}
                      >
                        {deltaPct > 0 ? '+' : ''}
                        {Math.abs(deltaPct) >= 100 ? Math.round(deltaPct) : deltaPct.toFixed(0)}%
                      </span>
                    </UiTooltip>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Configurable Funnel Block (#21) — hidden automatically when 0 steps selected */}
      {(() => {
        const activeFunnel = preferences.funnelMetrics ?? DEFAULT_FUNNEL_METRICS
        if (activeFunnel.length === 0) return null
        const s = data.summary
        const baseClicks = Math.max(s.clicks, 1)
        const baseUniq = Math.max(s.unique, 1)
        const funnelCatalog: Record<string, { label: string; val: number; pct: number; color: string }> = {
          clicks: { label: 'Клики', val: s.clicks, pct: s.clicks > 0 ? 100 : 0, color: 'bg-[#3B82F6]' },
          unique: { label: 'Уники', val: s.unique, pct: s.clicks > 0 ? (s.unique / baseClicks) * 100 : 0, color: 'bg-[#6366F1]' },
          allowed: {
            label: 'Чистый трафик',
            val: Math.max(s.clicks - s.bots, 0),
            pct: s.clicks > 0 ? (Math.max(s.clicks - s.bots, 0) / baseClicks) * 100 : 0,
            color: 'bg-[#10B981]',
          },
          bots: { label: 'Боты', val: s.bots, pct: s.clicks > 0 ? (s.bots / baseClicks) * 100 : 0, color: 'bg-[#F59E0B]' },
          proxies: { label: 'Прокси / VPN', val: s.proxies, pct: s.clicks > 0 ? (s.proxies / baseClicks) * 100 : 0, color: 'bg-[#F97316]' },
          empty_referrers: {
            label: 'Пустой реферер',
            val: s.emptyReferrers,
            pct: s.clicks > 0 ? (s.emptyReferrers / baseClicks) * 100 : 0,
            color: 'bg-slate-400',
          },
          lp_views: { label: 'LP Просмотры', val: s.lpViews, pct: s.unique > 0 ? (s.lpViews / baseUniq) * 100 : 0, color: 'bg-[#8B5CF6]' },
          lp_clicks: {
            label: 'LP Клики',
            val: s.lpClicks,
            pct: s.lpViews > 0 ? (s.lpClicks / s.lpViews) * 100 : 0,
            color: 'bg-[#0EA5E9]',
          },
          conversions: {
            label: 'Конверсии',
            val: s.conversions,
            pct: s.unique > 0 ? (s.conversions / baseUniq) * 100 : 0,
            color: 'bg-[#22C55E]',
          },
          registrations: {
            label: 'Регистрации',
            val: s.registrations,
            pct: s.unique > 0 ? (s.registrations / baseUniq) * 100 : 0,
            color: 'bg-[#14B8A6]',
          },
          leads: { label: 'Лиды (холд)', val: s.leads, pct: s.unique > 0 ? (s.leads / baseUniq) * 100 : 0, color: 'bg-[#F59E0B]' },
          sales: {
            label: 'Продажи',
            val: s.sales + s.deposits,
            pct: s.unique > 0 ? ((s.sales + s.deposits) / baseUniq) * 100 : 0,
            color: 'bg-[#10B981]',
          },
          deposits: {
            label: 'Депозиты',
            val: s.deposits,
            pct: s.unique > 0 ? (s.deposits / baseUniq) * 100 : 0,
            color: 'bg-[#059669]',
          },
          rejected: {
            label: 'Отклонённые',
            val: s.rejected,
            pct: s.conversions > 0 ? (s.rejected / s.conversions) * 100 : 0,
            color: 'bg-[#F43F5E]',
          },
        }
        const steps = activeFunnel.map((k) => funnelCatalog[k]).filter(Boolean)
        if (steps.length === 0) return null
        return (
          <div className="bg-[#111622] border border-[#1E2638] rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <h2 className="text-[14px] font-semibold text-white">Воронка событий</h2>
              <span className="text-[11.5px] text-slate-500">Настраивается в «Настроить метрики»</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-[repeat(auto-fit,minmax(132px,1fr))] gap-2.5">
              {steps.map((step) => (
                <div key={step.label} className="p-3 rounded-lg bg-[#0D121D] border border-[#1E2638] space-y-1.5 min-w-0">
                  <UiTooltip content={`${step.label}: ${fmtInt(step.val)} (${step.pct.toFixed(1)}%)`}>
                    <div className="text-[11.5px] text-slate-400 leading-snug line-clamp-2">
                      {step.label}
                    </div>
                  </UiTooltip>
                  <div className="text-[16px] sm:text-[17px] font-bold font-mono tabular-nums text-white leading-tight break-words">
                    {fmtInt(step.val)}
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#1E2638] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${step.color}`}
                      style={{ width: `${Math.min(100, Math.max(step.val > 0 ? 6 : 0, step.pct))}%` }}
                    />
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-500">{step.pct.toFixed(1)}%</div>
                </div>
              ))}
            </div>
          </div>
        )
      })()}

      {/* Traffic, Cloaking & Finance Multi-Series Chart */}
      <div className="bg-[#111622] border border-[#1E2638] rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-[14.5px] font-semibold text-white">
                {data.chartMode === 'daily' ? 'Динамика трафика и финансов по дням' : 'Динамика трафика и финансов по часам'}
              </h2>
              {rangeDays >= 2 && rangeDays <= 7 && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0D121D] border border-[#1E2638] text-[11px]">
                  <button
                    type="button"
                    onClick={() => setChartGranularity('hourly')}
                    className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      data.chartMode === 'hourly' ? 'bg-[#3B82F6] text-white font-medium' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Часы
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartGranularity('daily')}
                    className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      data.chartMode === 'daily' ? 'bg-[#3B82F6] text-white font-medium' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Дни
                  </button>
                </div>
              )}
            </div>
            <p className="text-[12px] text-slate-500 mt-0.5">
              ClickHouse Live • период:{' '}
              {dateRange.from === dateRange.to ? dateRange.from : `${dateRange.from} — ${dateRange.to}`}
              {' · '}нажмите на метрику для вкл/выкл
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {CHART_SERIES_META.map((s) => {
              const active = activeChartSeries.includes(s.key)
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => toggleChartSeries(s.key)}
                  className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-[11.5px] transition-all cursor-pointer ${
                    active
                      ? 'bg-[#161C2C] border-[#2C3752] text-slate-100 font-medium'
                      : 'bg-[#0D121D]/60 border-[#1E2638] text-slate-500 hover:text-slate-300 opacity-65 hover:opacity-100'
                  }`}
                >
                  <span
                    className={`shrink-0 ${s.kind === 'bar' ? 'w-2.5 h-2.5 rounded-xs' : 'w-2.5 h-2.5 rounded-full'}`}
                    style={{
                      backgroundColor: active ? s.color : 'transparent',
                      border: `1.5px solid ${s.color}`,
                    }}
                  />
                  <span>{s.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="h-[235px] sm:h-[265px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data.chart24h}
              margin={{ top: 8, right: hasRightAxis ? 4 : 8, left: -16, bottom: 0 }}
            >
              <defs>
                <linearGradient id="clicksGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3B82F6" stopOpacity={0.32} />
                  <stop offset="100%" stopColor="#3B82F6" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1E2638" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="hour"
                stroke="#64748B"
                tick={{ fill: '#64748B', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: '#1E2638' }}
                interval={data.chart24h.length > 30 ? Math.floor(data.chart24h.length / 8) : data.chart24h.length > 14 ? 2 : 0}
              />
              <YAxis
                yAxisId="left"
                stroke="#64748B"
                tick={{ fill: '#64748B', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
              />
              {hasRightAxis && (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#34D399"
                  tick={{ fill: '#6EE7B7', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => `$${v}`}
                  width={48}
                />
              )}
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null
                  const row = payload[0]?.payload as Record<string, any> | undefined
                  const clicks = Number(row?.clicks ?? 0)
                  const bots = Number(row?.bots ?? 0)
                  const convs = Number(row?.conversions ?? 0)
                  const cr = clicks > 0 ? (convs / clicks) * 100 : 0
                  const botPct = clicks > 0 ? (bots / clicks) * 100 : 0
                  return (
                    <div className="bg-[#0D111A] border border-[#2C3752] rounded-xl px-3.5 py-2.5 shadow-2xl text-[12px] min-w-[180px] space-y-1.5">
                      <div className="font-mono font-semibold text-white border-b border-[#1E2638] pb-1">
                        {String(label ?? '')}
                      </div>
                      <div className="space-y-1">
                        {CHART_SERIES_META.filter((m) => activeChartSeries.includes(m.key)).map((m) => {
                          const rawVal = Number(row?.[m.key] ?? 0)
                          const isMoney = m.axis === 'right'
                          const formatted = isMoney
                            ? `${m.key === 'profit' && rawVal > 0 ? '+' : rawVal < 0 ? '-' : ''}$${Math.abs(rawVal).toFixed(2)}`
                            : fmtInt(rawVal)
                          return (
                            <div key={m.key} className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5 text-slate-400">
                                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                                {m.label}
                              </span>
                              <span className="font-mono font-semibold text-slate-100 tabular-nums">{formatted}</span>
                            </div>
                          )
                        })}
                      </div>
                      {clicks > 0 && (
                        <div className="pt-1 border-t border-[#1E2638] flex items-center justify-between text-[11px] font-mono text-slate-400">
                          <span>CR: <span className="text-[#34D399]">{cr.toFixed(1)}%</span></span>
                          <span>Боты: <span className="text-[#F59E0B]">{botPct.toFixed(0)}%</span></span>
                        </div>
                      )}
                    </div>
                  )
                }}
              />
              {activeChartSeries.includes('bots') && (
                <Bar
                  yAxisId="left"
                  dataKey="bots"
                  fill="rgba(245, 158, 11, 0.28)"
                  stroke="#F59E0B"
                  strokeWidth={1}
                  radius={[3, 3, 0, 0]}
                  barSize={10}
                />
              )}
              {activeChartSeries.includes('proxies') && (
                <Bar
                  yAxisId="left"
                  dataKey="proxies"
                  fill="rgba(249, 115, 22, 0.28)"
                  stroke="#F97316"
                  strokeWidth={1}
                  radius={[3, 3, 0, 0]}
                  barSize={10}
                />
              )}
              {activeChartSeries.includes('conversions') && (
                <Bar
                  yAxisId="left"
                  dataKey="conversions"
                  fill="rgba(16, 185, 129, 0.35)"
                  stroke="#10B981"
                  strokeWidth={1}
                  radius={[3, 3, 0, 0]}
                  barSize={10}
                />
              )}
              {activeChartSeries.includes('clicks') && (
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="clicks"
                  stroke="#3B82F6"
                  strokeWidth={2.2}
                  fill="url(#clicksGradient)"
                />
              )}
              {activeChartSeries.includes('unique') && (
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="unique"
                  stroke="#818CF8"
                  strokeWidth={2}
                  dot={false}
                />
              )}
              {activeChartSeries.includes('revenue') && (
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="revenue"
                  stroke="#34D399"
                  strokeWidth={2.2}
                  dot={false}
                />
              )}
              {activeChartSeries.includes('cost') && (
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="cost"
                  stroke="#F43F5E"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                  dot={false}
                />
              )}
              {activeChartSeries.includes('profit') && (
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="profit"
                  stroke="#22D3EE"
                  strokeWidth={2}
                  dot={false}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Top Blocks Grid */}
      {preferences.topEntities.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {preferences.topEntities.map((entityKey) => {
            const title = entityLabelMap.get(entityKey) ?? entityKey
            const rows: TopBlockRow[] = data.topBlocks[entityKey] ?? []

            return (
              <div
                key={entityKey}
                className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden flex flex-col"
              >
                <div className="flex items-center justify-between px-4 py-3 border-b border-[#1E2638] bg-[#0D111A]/60">
                  <span className="text-[13.5px] font-semibold text-white">{title}</span>
                  <span className="text-[11px] font-mono text-slate-500">Записей: {rows.length}</span>
                </div>

                <div className="overflow-x-auto">
                  {(() => {
                    const defaultSortKey = preferences.topColumns[0] || 'clicks'
                    const activeSort = topSorts[entityKey] ?? { key: defaultSortKey, dir: 'desc' as const }
                    const sortedRows = [...rows].sort((a, b) => {
                      if (activeSort.key === '__name__') {
                        const an = a.name === '__unknown__' ? 'Неизвестный' : a.name
                        const bn = b.name === '__unknown__' ? 'Неизвестный' : b.name
                        return activeSort.dir === 'asc'
                          ? an.localeCompare(bn, 'ru')
                          : bn.localeCompare(an, 'ru')
                      }
                      const av = parseMetricNum(computeMetricValue(activeSort.key, a).text)
                      const bv = parseMetricNum(computeMetricValue(activeSort.key, b).text)
                      return activeSort.dir === 'asc' ? av - bv : bv - av
                    })
                    const nameColId = `${entityKey}:__name__`
                    const defaultNameW =
                      entityKey === 'countries' || entityKey === 'devices' || entityKey === 'connections'
                        ? 95
                        : 145
                    const nameW = topColWidths.getWidth(nameColId, defaultNameW) ?? defaultNameW
                    return (
                  <table className={topColWidths.getTableClass('text-left border-collapse')}>
                    <thead>
                      <tr className="border-b border-[#1E2638] text-[11px] font-medium text-slate-400 uppercase">
                        <th
                          onClick={() => toggleTopSort(entityKey, '__name__')}
                          style={topColWidths.getColStyle(nameColId, defaultNameW)}
                          className="relative overflow-hidden py-2.5 px-4 whitespace-nowrap cursor-pointer select-none hover:text-white transition-colors"
                        >
                          <span className="inline-flex items-center gap-1 max-w-full">
                            <TableHeaderLabel label={title} />
                            {activeSort.key === '__name__' &&
                              (activeSort.dir === 'desc' ? (
                                <ArrowDown className="w-3 h-3 text-[#60A5FA] shrink-0" />
                              ) : (
                                <ArrowUp className="w-3 h-3 text-[#60A5FA] shrink-0" />
                              ))}
                          </span>
                          <ColumnResizeHandle
                            colId={nameColId}
                            currentWidth={nameW}
                            onResize={topColWidths.setWidth}
                            onReset={topColWidths.resetWidth}
                            onFreeze={topColWidths.freezeWidths}
                          />
                        </th>
                        {preferences.topColumns.map((colKey) => {
                          const isSorted = activeSort.key === colKey
                          const fullLabel = metricLabelMap.get(colKey)?.label || colKey
                          const shortLabel = SHORT_TOP_LABELS[colKey] || fullLabel
                          const mw = topColWidths.getWidth(colKey)
                          return (
                            <th
                              key={colKey}
                              onClick={() => toggleTopSort(entityKey, colKey)}
                              style={topColWidths.getColStyle(colKey)}
                              className={`relative overflow-hidden py-2.5 px-2.5 text-right whitespace-nowrap cursor-pointer select-none transition-colors ${
                                isSorted ? 'text-white' : 'hover:text-slate-200'
                              }`}
                            >
                              <span className="inline-flex items-center justify-end gap-1 max-w-full">
                                <TableHeaderLabel label={shortLabel} fullLabel={fullLabel} />
                                {isSorted &&
                                  (activeSort.dir === 'desc' ? (
                                    <ArrowDown className="w-3 h-3 text-[#60A5FA] shrink-0" />
                                  ) : (
                                    <ArrowUp className="w-3 h-3 text-[#60A5FA] shrink-0" />
                                  ))}
                              </span>
                              <ColumnResizeHandle
                                colId={colKey}
                                currentWidth={mw}
                                onResize={topColWidths.setWidth}
                                onReset={topColWidths.resetWidth}
                                onFreeze={topColWidths.freezeWidths}
                              />
                            </th>
                          )
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2638]/60 text-[12.5px]">
                      {sortedRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={preferences.topColumns.length + 1}
                            className="py-6 text-center text-[12px] text-slate-500"
                          >
                            Нет данных за выбранный период
                          </td>
                        </tr>
                      ) : (
                        sortedRows.map((row) => {
                          const matchedCamp =
                            entityKey === 'campaigns'
                              ? campaigns.find((c) => c.name === row.name)
                              : undefined
                          const displayName = row.name === '__unknown__' ? 'Неизвестный' : row.name
                          return (
                            <tr
                              key={row.name}
                              onClick={() => matchedCamp && onOpenCampaign(matchedCamp.id)}
                              className={`hover:bg-[#161C2C]/70 transition-colors ${
                                matchedCamp ? 'cursor-pointer' : ''
                              }`}
                            >
                              <td className="py-2.5 px-4 font-medium text-slate-200 whitespace-nowrap">
                                {entityKey === 'countries' ? (
                                  <CountryBadge code={row.name} />
                                ) : entityKey === 'devices' ? (
                                  <DeviceIcon value={row.name} />
                                ) : entityKey === 'connections' ? (
                                  <ConnectionIcon value={row.name} />
                                ) : (
                                  <TruncatedCell text={displayName} maxWidth={Math.max(64, nameW - 24)} />
                                )}
                              </td>
                              {preferences.topColumns.map((colKey) => {
                                const cell = computeMetricValue(colKey, row)
                                const cls =
                                  cell.tone === 'green'
                                    ? 'text-[#10B981]'
                                    : cell.tone === 'red'
                                      ? 'text-[#F43F5E]'
                                      : cell.tone === 'amber'
                                        ? 'text-[#F59E0B]'
                                        : 'text-slate-300'
                                return (
                                  <td
                                    key={colKey}
                                    className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${cls}`}
                                  >
                                    {cell.text}
                                  </td>
                                )
                              })}
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                    )
                  })()}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Recent Clicks Block */}
      {preferences.recentClickColumns.length > 0 && (
        <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-[#1E2638]">
            <div>
              <h2 className="text-[14px] font-semibold text-white">Последние клики</h2>
              <p className="text-[11.5px] text-slate-500">
                Реальные клики из ClickHouse • колонки настраиваются в «Настроить метрики»
              </p>
            </div>
            <button
              onClick={onOpenLogs}
              className="inline-flex items-center gap-1 text-[12.5px] text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
            >
              <span>Все логи</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className={recentColWidths.getTableClass('text-left border-collapse')}>
              <thead>
                <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] font-medium text-slate-400 uppercase">
                  {preferences.recentClickColumns.map((col) => {
                    const w = recentColWidths.getWidth(col)
                    return (
                      <th
                        key={col}
                        style={recentColWidths.getColStyle(col)}
                        className="relative overflow-hidden py-2.5 px-3.5 whitespace-nowrap select-none"
                      >
                        <TableHeaderLabel label={recentColLabelMap.get(col) ?? col} />
                        <ColumnResizeHandle
                          colId={col}
                          currentWidth={w}
                          onResize={recentColWidths.setWidth}
                          onReset={recentColWidths.resetWidth}
                          onFreeze={recentColWidths.freezeWidths}
                        />
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2638]/60 text-[12.5px]">
                {data.recentClicks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={preferences.recentClickColumns.length}
                      className="py-8 text-center text-[12.5px] text-slate-500"
                    >
                      Кликов пока нет — перейдите по трекинг-ссылке любой кампании
                    </td>
                  </tr>
                ) : (
                  data.recentClicks.map((log: any) => {
                    const hasRevenue = Number(log.revenue) > 0 || Number(log.conversions ?? 0) > 0 || Boolean(log.conversionStatus)
                    const rowAccent = hasRevenue
                      ? 'border-l-2 border-l-[#10B981] bg-[#10B981]/[0.04]'
                      : log.verdict === 'bot'
                        ? 'border-l-2 border-l-[#F43F5E]/70'
                        : log.verdict === 'proxy'
                          ? 'border-l-2 border-l-[#F59E0B]/70'
                          : 'border-l-2 border-l-transparent'
                    return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedClick(log)}
                      className={`hover:bg-[#161C2C]/80 transition-colors cursor-pointer ${rowAccent}`}
                    >
                      {preferences.recentClickColumns.map((col) => {
                        const fmtVal = (v: string) => (v === '__unknown__' ? 'Неизвестный' : v || '—')
                        const colW = recentColWidths.getWidth(col)
                        switch (col) {
                          case 'event_id':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <CopyableText text={String(log.id ?? '')} maxWidth={colW ?? 130} />
                              </td>
                            )
                          case 'datetime':
                            return (
                              <td key={col} className="py-2.5 px-3.5 font-mono text-slate-300 whitespace-nowrap">
                                {log.time}
                              </td>
                            )
                          case 'campaign':
                            return (
                              <td key={col} className="py-2.5 px-3.5 font-medium text-slate-200 whitespace-nowrap">
                                <TruncatedCell text={log.campaign} maxWidth={colW ?? 150} />
                              </td>
                            )
                          case 'flow':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-300 whitespace-nowrap">
                                <TruncatedCell text={log.stream} maxWidth={colW ?? 160} />
                              </td>
                            )
                          case 'os':
                            return (
                              <td key={col} className="py-2.5 px-3.5 whitespace-nowrap">
                                <OSIcon value={log.os} />
                              </td>
                            )
                          case 'os_version':
                            return (
                              <td key={col} className="py-2.5 px-3.5 font-mono text-[12px] text-slate-300 whitespace-nowrap">
                                <TruncatedCell text={log.osVersion} maxWidth={colW ?? 110} mono />
                              </td>
                            )
                          case 'browser':
                            return (
                              <td key={col} className="py-2.5 px-3.5 whitespace-nowrap">
                                <BrowserIcon value={log.browser} />
                              </td>
                            )
                          case 'browser_version':
                            return (
                              <td key={col} className="py-2.5 px-3.5 font-mono text-[12px] text-slate-300 whitespace-nowrap">
                                <TruncatedCell text={log.browserVersion} maxWidth={colW ?? 120} mono />
                              </td>
                            )
                          case 'ip':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-200 whitespace-nowrap">
                                <CopyableText text={String(log.ip ?? '')} compactIP maxWidth={colW ?? 155} />
                              </td>
                            )
                          case 'country':
                            return (
                              <td key={col} className="py-2.5 px-3.5 whitespace-nowrap">
                                <CountryBadge code={log.country} />
                              </td>
                            )
                          case 'region':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={fmtVal(log.region)} maxWidth={colW ?? 140} />
                              </td>
                            )
                          case 'city':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={fmtVal(log.city)} maxWidth={colW ?? 140} />
                              </td>
                            )
                          case 'language':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-300 whitespace-nowrap">
                                <TruncatedCell text={formatLanguageName(log.language)} maxWidth={colW ?? 130} />
                              </td>
                            )
                          case 'device_type':
                            return (
                              <td key={col} className="py-2.5 px-3.5 whitespace-nowrap">
                                <DeviceIcon value={log.device} />
                              </td>
                            )
                          case 'device_model':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-300 whitespace-nowrap">
                                <TruncatedCell text={fmtVal(log.deviceModel)} maxWidth={colW ?? 160} />
                              </td>
                            )
                          case 'isp':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={fmtVal(log.isp)} maxWidth={colW ?? 165} />
                              </td>
                            )
                          case 'mobile_operator':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-300 whitespace-nowrap">
                                <TruncatedCell text={fmtVal(log.mobileOperator)} maxWidth={colW ?? 140} />
                              </td>
                            )
                          case 'connection_type':
                            return (
                              <td key={col} className="py-2.5 px-3.5 whitespace-nowrap">
                                <ConnectionIcon value={log.connectionType} />
                              </td>
                            )
                          case 'x_requested_with':
                            return (
                              <td key={col} className="py-2.5 px-3.5 whitespace-nowrap">
                                <XRWIcon value={log.xRequestedWith} />
                              </td>
                            )
                          case 'bot':
                            return (
                              <td key={col} className="py-2.5 px-3.5 whitespace-nowrap">
                                {log.verdict === 'allowed' ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#10B981]/12 text-[#10B981] text-[11px]">
                                      <ShieldCheck className="w-3 h-3" />
                                      Нет
                                    </span>
                                    {Boolean(log.isProxy) && (
                                      <UiTooltip content="Трафик через VPN / Дата-центр (пропущен на оффер)">
                                        <span className="px-1.5 py-0.5 rounded bg-[#F59E0B]/15 text-[#FBBF24] text-[10.5px] font-medium">
                                          VPN
                                        </span>
                                      </UiTooltip>
                                    )}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F59E0B]/12 text-[#F59E0B] text-[11px]">
                                      <ShieldAlert className="w-3 h-3" />
                                      {log.verdict === 'bot'
                                        ? 'Бот'
                                        : log.verdict === 'proxy'
                                          ? 'Прокси'
                                          : 'Перехват'}
                                    </span>
                                    {Boolean(log.isProxy) && log.verdict !== 'proxy' && (
                                      <UiTooltip content="Трафик через VPN / Дата-центр">
                                        <span className="px-1.5 py-0.5 rounded bg-[#F59E0B]/15 text-[#FBBF24] text-[10.5px] font-medium">
                                          VPN
                                        </span>
                                      </UiTooltip>
                                    )}
                                  </span>
                                )}
                              </td>
                            )
                          case 'verdict_reason':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={log.verdictReason} maxWidth={colW ?? 190} />
                              </td>
                            )
                          case 'proxy':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-300 whitespace-nowrap">
                                {log.isProxy || log.verdict === 'proxy' ? 'Да' : 'Нет'}
                              </td>
                            )
                          case 'destination':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-300 whitespace-nowrap">
                                <DestinationBadge
                                  destination={log.destination}
                                  verdictReason={log.verdictReason}
                                  maxWidth={colW ?? 190}
                                />
                              </td>
                            )
                          case 'conversion': {
                            const hasConv = Number(log.conversions ?? 0) > 0 || Boolean(log.conversionStatus)
                            const st = String(log.conversionStatus || '').toLowerCase()
                            return (
                              <td key={col} className="py-2.5 px-3.5 whitespace-nowrap">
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
                                          : `Конв. (${log.conversions})`}
                                  </span>
                                ) : (
                                  <span className="text-slate-600">—</span>
                                )}
                              </td>
                            )
                          }
                          case 'revenue': {
                            const rev = Number(log.revenue ?? 0)
                            return (
                              <td
                                key={col}
                                className={`py-2.5 px-3.5 font-mono tabular-nums whitespace-nowrap ${
                                  rev > 0 ? 'text-[#34D399] font-semibold' : 'text-slate-500'
                                }`}
                              >
                                {rev > 0 ? `+$${rev.toFixed(2)}` : '$0.00'}
                              </td>
                            )
                          }
                          case 'subid':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-300 whitespace-nowrap">
                                <CopyableText text={String(log.subId1 ?? '')} maxWidth={colW ?? 155} />
                              </td>
                            )
                          case 'sub_id_2':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={log.subId2} maxWidth={colW ?? 140} mono />
                              </td>
                            )
                          case 'sub_id_3':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={log.subId3} maxWidth={colW ?? 140} mono />
                              </td>
                            )
                          case 'sub_id_4':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={log.subId4} maxWidth={colW ?? 140} mono />
                              </td>
                            )
                          case 'sub_id_5':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={log.subId5} maxWidth={colW ?? 140} mono />
                              </td>
                            )
                          case 'keyword':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={log.keyword} maxWidth={colW ?? 150} mono />
                              </td>
                            )
                          case 'referer':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={log.referer || '(пусто)'} maxWidth={colW ?? 165} />
                              </td>
                            )
                          case 'user_agent':
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-[11.5px] text-slate-400 whitespace-nowrap">
                                <TruncatedCell text={log.userAgent} maxWidth={colW ?? 210} mono />
                              </td>
                            )
                          case 'latency':
                            return (
                              <td key={col} className="py-2.5 px-3.5 font-mono text-[#10B981] whitespace-nowrap">
                                {Number(log.latencyMs ?? 0).toFixed(2)} мс
                              </td>
                            )
                          default:
                            return (
                              <td key={col} className="py-2.5 px-3.5 text-slate-500 whitespace-nowrap">
                                —
                              </td>
                            )
                        }
                      })}
                    </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <DashboardPreferencesModal
        open={prefsOpen}
        preferences={preferences}
        onClose={() => setPrefsOpen(false)}
        onApply={onPreferencesChange}
      />

      <ClickDetailsModal click={selectedClick} onClose={() => setSelectedClick(null)} />
    </div>
  )
}
