import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  X,
  ShieldCheck,
  ShieldAlert,
  Copy,
  Check,
  Globe,
  Smartphone,
  GitBranch,
  Tag,
  Ban,
  Code2,
  LayoutGrid,
  Search,
  Terminal,
  Link2,
  ArrowUpRight,
} from 'lucide-react'
import { api } from '../api/client'
import { formatLanguageName } from '../utils/languageNames'
import {
  BrowserIcon,
  ConnectionIcon,
  CountryBadge,
  DeviceIcon,
  OSIcon,
  XRWIcon,
  DestinationBadge,
} from './ui/MetaIcons'
import { Tooltip } from './ui/Tooltip'

interface ClickDetailsModalProps {
  click: any | null
  onClose: () => void
}

interface JSTelemetryData {
  passed?: boolean
  riskScore?: number
  reasons?: string[]
  gpu?: string
  screen?: string
  dpr?: number
  maxTouchPoints?: number
  cpu?: number
  memoryGb?: number
  timezone?: string
  tzMismatch?: boolean
  tzMismatchNote?: string
  connType?: string
  connEffective?: string
  connRtt?: number
  connDownlink?: number
  isIOSWebView?: boolean
  languages?: string[]
  model?: string
  platformVersion?: string
  browserFullVersion?: string
  architecture?: string
  webdriver?: boolean
  fingerprint?: string
  elapsedMs?: number
}

interface ParsedRawRequest {
  method?: string
  host?: string
  path?: string
  rawQuery?: string
  proto?: string
  remoteAddr?: string
  query?: Record<string, string>
  headers?: Record<string, string>
  jsTelemetry?: JSTelemetryData
}

const fmt = (v?: string | null) => (!v || v === '__unknown__' ? 'Неизвестный' : v)

const KEY_TRACKING_HEADERS = new Set([
  'user-agent',
  'x-requested-with',
  'referer',
  'accept-language',
  'cf-connecting-ip',
  'cf-ipcountry',
  'cf-ipcity',
  'cf-region',
  'x-forwarded-for',
  'x-real-ip',
  'sec-ch-ua',
  'sec-ch-ua-mobile',
  'sec-ch-ua-platform',
  'via',
])

export function ClickDetailsModal({ click, onClose }: ClickDetailsModalProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'raw'>('overview')
  const [headerSearch, setHeaderSearch] = useState('')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [addedBot, setAddedBot] = useState<{ ip?: boolean; ua?: boolean }>({})

  // Reset per-click modal state whenever a different click is opened
  useEffect(() => {
    setAddedBot({})
    setActiveTab('overview')
    setHeaderSearch('')
    setCopiedKey(null)
  }, [click?.id])

  const rawParsed = useMemo<ParsedRawRequest | null>(() => {
    if (!click?.rawRequest) return null
    try {
      return JSON.parse(click.rawRequest) as ParsedRawRequest
    } catch {
      return null
    }
  }, [click?.rawRequest])

  const headerEntries = useMemo(() => {
    const hdrs = rawParsed?.headers ?? {}
    const list = Object.entries(hdrs).sort(([a], [b]) => a.localeCompare(b))
    const q = headerSearch.trim().toLowerCase()
    if (!q) return list
    return list.filter(([k, v]) => k.toLowerCase().includes(q) || v.toLowerCase().includes(q))
  }, [rawParsed, headerSearch])

  const queryEntries = useMemo(() => {
    return Object.entries(rawParsed?.query ?? {}).sort(([a], [b]) => a.localeCompare(b))
  }, [rawParsed])

  // Lock background page scroll while modal is open & close on Escape
  useEffect(() => {
    if (!click) return
    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    const mainEl = document.querySelector('main')
    const prevMainOverflow = mainEl ? mainEl.style.overflow : ''
    if (mainEl) mainEl.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevBodyOverflow
      document.documentElement.style.overflow = prevHtmlOverflow
      if (mainEl) mainEl.style.overflow = prevMainOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [click, onClose])

  // Sync real ban status from backend whenever a click is opened
  useEffect(() => {
    if (!click) return
    let cancelled = false
    api
      .checkBotDB(click.ip || '', click.userAgent || '')
      .then((res) => {
        if (!cancelled) setAddedBot({ ip: Boolean(res?.ip), ua: Boolean(res?.ua) })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [click?.id, click?.ip, click?.userAgent])

  if (!click) return null

  const toggleBan = async (kind: 'ip' | 'ua', value: string) => {
    if (!value) return
    const isBanned = Boolean(addedBot[kind])
    try {
      if (isBanned) {
        await api.quickRemoveBotDB(kind, value)
        setAddedBot((prev) => ({ ...prev, [kind]: false }))
      } else {
        await api.quickAddBotDB(kind, value)
        setAddedBot((prev) => ({ ...prev, [kind]: true }))
      }
    } catch {
      // ignore
    }
  }

  const isAllowed = click.verdict === 'allowed'
  const postbackExample = `${window.location.origin}/postback?subid=${encodeURIComponent(click.id)}&status=sale&payout=35&tid=tx_${click.id}`
  const totalHeadersCount = Object.keys(rawParsed?.headers ?? {}).length
  const fullRawUrl = rawParsed
    ? `${rawParsed.host ? `https://${rawParsed.host}` : ''}${rawParsed.path || '/'}${rawParsed.rawQuery ? `?${rawParsed.rawQuery}` : ''}`
    : ''

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 1500)
  }

  const drillDown = (target: 'reports' | 'logs', field: string, value: string) => {
    if (!value || value === '—' || value === '__unknown__') return
    try {
      if (target === 'logs') {
        sessionStorage.setItem('traxio_logs_search', value)
      } else {
        sessionStorage.setItem('traxio_report_drill', JSON.stringify({ field, value }))
      }
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent('traxio:drilldown', { detail: { target, field, value } }))
    onClose()
  }

  const allHeadersPlainText = Object.entries(rawParsed?.headers ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n')

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-5 overflow-hidden overscroll-contain"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Детали клика"
    >
      <div
        className="w-full max-w-4xl max-h-[94dvh] sm:max-h-[90dvh] flex flex-col bg-[#111622] border-t sm:border border-[#2C3752] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-[#1E2638] bg-[#0D111A] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {isAllowed ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#10B981]/15 border border-[#10B981]/30 text-[#10B981] text-[12px] font-semibold">
                  <ShieldCheck className="w-4 h-4" />
                  Пропущен
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-[#F59E0B] text-[12px] font-semibold">
                  <ShieldAlert className="w-4 h-4" />
                  {click.verdict === 'bot' ? 'Бот' : click.verdict === 'proxy' ? 'Прокси / VPN' : 'Перехват'}
                </span>
              )}

              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-semibold text-white">Детали клика</span>
                  <button
                    type="button"
                    onClick={() => copyText('id', click.id)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#161C2C] border border-[#2C3752] font-mono text-[12px] text-[#93C5FD] hover:text-white cursor-pointer"
                  >
                    <span>{click.id}</span>
                    {copiedKey === 'id' ? <Check className="w-3 h-3 text-[#10B981]" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
                <div className="text-[11.5px] font-mono text-slate-500 mt-0.5">
                  Время:{' '}
                  {click.ts
                    ? String(click.ts)
                        .replace('T', ' ')
                        .replace(/(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, (_, _ms, tz) => (tz === 'Z' ? ' UTC' : ` ${tz}`))
                    : click.time}{' '}
                  · Задержка: <span className="text-[#10B981]">{Number(click.latencyMs ?? 0).toFixed(2)} мс</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Modal Tabs */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#111622] border border-[#1E2638] gap-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`inline-flex items-center justify-center gap-1.5 h-7 px-3 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                activeTab === 'overview' ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span className="leading-none -translate-y-[1px]">Обзор клика</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('raw')}
              className={`inline-flex items-center justify-center gap-1.5 h-7 px-3 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                activeTab === 'raw' ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5 shrink-0" />
              <span className="leading-none -translate-y-[1px]">Сырой запрос (HTTP)</span>
              {totalHeadersCount > 0 && (
                <span
                  className={`inline-flex items-center justify-center h-4 min-w-[18px] px-1 rounded text-[10px] font-mono leading-none ${
                    activeTab === 'raw' ? 'bg-white/20 text-white' : 'bg-[#1E2638] text-slate-300'
                  }`}
                >
                  {totalHeadersCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5 text-[13px]">
          {activeTab === 'overview' ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Routing & Verdict */}
                <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#60A5FA] pb-1.5 border-b border-[#1E2638]">
                    <GitBranch className="w-3.5 h-3.5" />
                    Маршрутизация и вердикт
                  </div>
                  {[
                    ['Кампания', click.campaign || '—'],
                    ['Поток', click.stream || '—'],
                    ['Причина вердикта', click.verdictReason || '—'],
                    [
                      'Назначение',
                      <DestinationBadge
                        key="dest"
                        destination={click.destination}
                        verdictReason={click.verdictReason}
                        maxWidth={260}
                      />,
                    ],
                    ['Домен', click.domain || '—'],
                    ['Источник', click.sourceName || '—'],
                    [
                      'Конверсия / Доход',
                      Number(click.revenue ?? 0) > 0 || Number(click.conversions ?? 0) > 0
                        ? `${click.conversionStatus === 'lead' ? 'Лид' : 'Продажа'} (+$${Number(click.revenue ?? 0).toFixed(2)})`
                        : 'Нет конверсий ($0.00)',
                    ],
                    ['Расход клика', `$${Number(click.cost ?? 0).toFixed(3)}`],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-start justify-between gap-3">
                      <span className="text-slate-500 shrink-0">{k}</span>
                      <span className="text-slate-200 font-medium text-right break-all">{v}</span>
                    </div>
                  ))}
                </div>

                {/* Geo & Network */}
                <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#10B981] pb-1.5 border-b border-[#1E2638]">
                    <Globe className="w-3.5 h-3.5" />
                    Сеть и Гео (GeoLite2 + DB-IP)
                  </div>
                  {(
                    [
                      [
                      'IP-адрес',
                      click.ip ? (
                        <span key="ip" className="inline-flex items-center gap-1.5">
                          <span>{click.ip}</span>
                          <button
                            type="button"
                            title="Найти все клики с этого IP в Логах"
                            onClick={() => drillDown('logs', 'IP', click.ip)}
                            className="p-0.5 rounded text-slate-500 hover:text-[#60A5FA] hover:bg-[#3B82F6]/15 cursor-pointer"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ) : (
                        '—'
                      ),
                    ],
                      ['Страна', <CountryBadge key="c" code={click.country} />],
                      ['Регион', fmt(click.region)],
                      ['Город', fmt(click.city)],
                      ['ISP / Провайдер', fmt(click.isp)],
                      ['Мобильный оператор', fmt(click.mobileOperator)],
                      ['Тип соединения', <ConnectionIcon key="ct" value={click.connectionType} />],
                    ] as [string, React.ReactNode][]
                  ).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 shrink-0">{k}</span>
                      <span className="text-slate-200 font-medium text-right break-all">{v}</span>
                    </div>
                  ))}
                </div>

                {/* Device & Browser */}
                <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#A78BFA] pb-1.5 border-b border-[#1E2638]">
                    <Smartphone className="w-3.5 h-3.5" />
                    Устройство и браузер
                  </div>
                  {(
                    [
                      ['Тип устройства', <DeviceIcon key="dv" value={click.device} />],
                      ['Модель устройства', fmt(click.deviceModel)],
                      [
                        'Операционная система',
                        <span key="os" className="inline-flex items-center gap-1.5">
                          <OSIcon value={click.os} />
                          {click.osVersion && (
                            <span className="font-mono text-[11.5px] text-slate-300">{click.osVersion}</span>
                          )}
                        </span>,
                      ],
                      [
                        'Браузер',
                        <span key="br" className="inline-flex items-center gap-1.5">
                          <BrowserIcon value={click.browser} />
                          {click.browserVersion && (
                            <span className="font-mono text-[11.5px] text-slate-300">{click.browserVersion}</span>
                          )}
                        </span>,
                      ],
                      ['Язык браузера', formatLanguageName(click.language)],
                    ] as [string, React.ReactNode][]
                  ).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 shrink-0">{k}</span>
                      <span className="text-slate-200 font-medium text-right break-all">{v}</span>
                    </div>
                  ))}
                </div>

                {/* Tracking Parameters */}
                <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#F59E0B] pb-1.5 border-b border-[#1E2638]">
                    <Tag className="w-3.5 h-3.5" />
                    Параметры и Sub ID
                  </div>
                  {(
                    [
                      [
                        'Sub ID 1',
                        click.subId1 ? (
                          <span key="s1" className="inline-flex items-center gap-1.5">
                            <span>{click.subId1}</span>
                            <button
                              type="button"
                              title="Открыть отчёт по этому Sub ID 1"
                              onClick={() => drillDown('reports', 'Sub ID 1', click.subId1)}
                              className="p-0.5 rounded text-slate-500 hover:text-[#60A5FA] hover:bg-[#3B82F6]/15 cursor-pointer"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ) : (
                          '—'
                        ),
                      ],
                      ['Sub ID 2', click.subId2 || '—'],
                      ['Sub ID 3', click.subId3 || '—'],
                      ['Sub ID 4', click.subId4 || '—'],
                      ['Sub ID 5', click.subId5 || '—'],
                      ['Keyword', click.keyword || '—'],
                      ['Site / Площадка', click.site || '—'],
                      ['X-Requested-With', <XRWIcon key="xrw" value={click.xRequestedWith} />],
                      ['Referer', click.referer || '(пусто)'],
                    ] as [string, React.ReactNode][]
                  ).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 shrink-0">{k}</span>
                      <span className="text-slate-200 font-mono text-[12px] text-right break-all">{v}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* JS Telemetry & Anti-Bot Card (when click passed through JS Challenge) */}
              {rawParsed?.jsTelemetry && (
                <div className="bg-[#0D121D] border border-[#2C3752] rounded-xl p-4 space-y-2.5 text-[12.5px]">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#1E2638]">
                    <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                      <Code2 className="w-3.5 h-3.5" />
                      JS-телеметрия (браузер)
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        rawParsed.jsTelemetry.passed
                          ? 'bg-[#10B981]/15 text-[#34D399]'
                          : 'bg-[#F43F5E]/15 text-[#FDA4AF]'
                      }`}
                    >
                      {rawParsed.jsTelemetry.passed
                        ? `Пройдена (${rawParsed.jsTelemetry.elapsedMs ?? 0} мс)`
                        : `Заблокирован · Риск ${rawParsed.jsTelemetry.riskScore ?? 0}`}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                    {(
                      [
                        ['Видеокарта (GPU)', rawParsed.jsTelemetry.gpu || '—'],
                        [
                          'Экран / DPR',
                          rawParsed.jsTelemetry.screen
                            ? `${rawParsed.jsTelemetry.screen}${rawParsed.jsTelemetry.dpr ? ` · DPR ${rawParsed.jsTelemetry.dpr}` : ''}`
                            : '—',
                        ],
                        ['Часовой пояс браузера', rawParsed.jsTelemetry.timezone || '—'],
                        ...(rawParsed.jsTelemetry.connType || rawParsed.jsTelemetry.connEffective
                          ? [
                              [
                                'Сеть браузера (API)',
                                [
                                  rawParsed.jsTelemetry.connType,
                                  rawParsed.jsTelemetry.connEffective?.toUpperCase(),
                                  rawParsed.jsTelemetry.connRtt ? `RTT ${rawParsed.jsTelemetry.connRtt} мс` : '',
                                  rawParsed.jsTelemetry.connDownlink ? `${rawParsed.jsTelemetry.connDownlink} Мбит/с` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · '),
                              ] as [string, string],
                            ]
                          : []),
                        ...(rawParsed.jsTelemetry.isIOSWebView
                          ? [['iOS In-App WebView', 'Да (WKWebView)'] as [string, string]]
                          : []),
                        [
                          'CPU / RAM',
                          rawParsed.jsTelemetry.cpu || rawParsed.jsTelemetry.memoryGb
                            ? `${rawParsed.jsTelemetry.cpu || '?'} ядер · ${rawParsed.jsTelemetry.memoryGb || '?'} ГБ`
                            : '—',
                        ],
                        ['Тач-точки (maxTouchPoints)', String(rawParsed.jsTelemetry.maxTouchPoints ?? 0)],
                        ['WebDriver (автоматизация)', rawParsed.jsTelemetry.webdriver ? 'Да (бот)' : 'Нет'],
                        ['Canvas Fingerprint', rawParsed.jsTelemetry.fingerprint || '—'],
                        [
                          'Языки системы',
                          rawParsed.jsTelemetry.languages?.length
                            ? rawParsed.jsTelemetry.languages.join(', ')
                            : '—',
                        ],
                      ] as [string, string][]
                    ).map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between gap-3">
                        <span className="text-slate-500 shrink-0">{k}</span>
                        <span className="text-slate-200 font-mono text-[12px] text-right break-all">{v}</span>
                      </div>
                    ))}
                  </div>
                  {rawParsed.jsTelemetry.tzMismatch && rawParsed.jsTelemetry.tzMismatchNote && (
                    <div className="pt-2 border-t border-[#1E2638] text-[12px] text-[#FBBF24]">
                      Несовпадение часового пояса (возможен VPN/прокси): {rawParsed.jsTelemetry.tzMismatchNote}
                    </div>
                  )}
                  {rawParsed.jsTelemetry.reasons && rawParsed.jsTelemetry.reasons.length > 0 && (
                    <div className="pt-2 border-t border-[#1E2638] text-[12px] text-[#FDA4AF]">
                      Сработавшие антибот-сигналы: {rawParsed.jsTelemetry.reasons.join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {/* Full User-Agent + 1-click BotDB Actions */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] text-slate-400 font-medium">User-Agent</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {click.ip && (
                      <Tooltip content={addedBot.ip ? 'Нажмите, чтобы убрать IP из базы ботов' : 'Добавить IP в базу ботов'}>
                        <button
                          type="button"
                          onClick={() => toggleBan('ip', click.ip)}
                          className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11.5px] font-medium leading-none cursor-pointer transition-colors ${
                            addedBot.ip
                              ? 'bg-[#10B981]/12 border-[#10B981]/30 hover:border-[#F43F5E]/50 text-[#34D399]'
                              : 'bg-[#1A1219] border-[#9F1239]/50 hover:border-[#F43F5E]/60 text-[#F1D5DC]'
                          }`}
                        >
                          {addedBot.ip ? <Check className="w-3 h-3" /> : <Ban className="w-3 h-3 text-[#FB7185]" />}
                          <span>{addedBot.ip ? 'IP в базе ботов' : '+ IP в базу ботов'}</span>
                        </button>
                      </Tooltip>
                    )}
                    {click.userAgent && (
                      <Tooltip content={addedBot.ua ? 'Нажмите, чтобы убрать UA из базы ботов' : 'Добавить UA в базу ботов'}>
                        <button
                          type="button"
                          onClick={() => toggleBan('ua', click.userAgent)}
                          className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11.5px] font-medium leading-none cursor-pointer transition-colors ${
                            addedBot.ua
                              ? 'bg-[#10B981]/12 border-[#10B981]/30 hover:border-[#F43F5E]/50 text-[#34D399]'
                              : 'bg-[#1A1219] border-[#9F1239]/50 hover:border-[#F43F5E]/60 text-[#F1D5DC]'
                          }`}
                        >
                          {addedBot.ua ? <Check className="w-3 h-3" /> : <Ban className="w-3 h-3 text-[#FB7185]" />}
                          <span>{addedBot.ua ? 'UA в базе ботов' : '+ UA в базу ботов'}</span>
                        </button>
                      </Tooltip>
                    )}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#0A0D14] border border-[#1E2638] font-mono text-[12px] text-slate-300 break-all">
                  {click.userAgent || '(пусто)'}
                </div>
              </div>

              {/* Quick S2S Postback tester snippet */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] text-slate-400 font-medium">Тестовый S2S Postback для этого клика</span>
                  <button
                    type="button"
                    onClick={() => copyText('pb', postbackExample)}
                    className="inline-flex items-center gap-1 text-[11.5px] text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                  >
                    {copiedKey === 'pb' ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'pb' ? 'Скопировано' : 'Копировать'}</span>
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-[#0A0D14] border border-[#1E2638] font-mono text-[11.5px] text-[#93C5FD] break-all">
                  {postbackExample}
                </div>
              </div>
            </>
          ) : !rawParsed ? (
            <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-6 text-center space-y-2">
              <Terminal className="w-7 h-7 text-slate-500 mx-auto" />
              <div className="text-[14px] font-medium text-slate-200">
                Сырые HTTP-заголовки для этого клика не сохранены
              </div>
              <p className="text-[12.5px] text-slate-500 max-w-md mx-auto">
                Этот клик был записан до обновления v1.0.16. Для всех новых переходов здесь автоматически
                отображается 100% оригинальный HTTP-запрос (все заголовки, GET-параметры и сырой JSON).
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Request Line Summary */}
              <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E2638]">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#60A5FA]">
                    <Terminal className="w-3.5 h-3.5" />
                    <span>Входящий HTTP-запрос</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyText('raw-url', fullRawUrl)}
                      className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-[#161C2C] hover:bg-[#1E2638] border border-[#2C3752] text-[11.5px] text-slate-200 cursor-pointer"
                    >
                      {copiedKey === 'raw-url' ? (
                        <Check className="w-3 h-3 text-[#10B981]" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400" />
                      )}
                      <span>{copiedKey === 'raw-url' ? 'Скопировано' : 'Копировать URL'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText('raw-json', JSON.stringify(rawParsed, null, 2))}
                      className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-[#3B82F6]/15 hover:bg-[#3B82F6]/25 border border-[#3B82F6]/35 text-[11.5px] text-[#93C5FD] cursor-pointer"
                    >
                      {copiedKey === 'raw-json' ? (
                        <Check className="w-3 h-3 text-[#10B981]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedKey === 'raw-json' ? 'JSON скопирован' : 'Копировать JSON'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-[#0A0D14] border border-[#1E2638] font-mono text-[12px]">
                  <span className="px-2 py-0.5 rounded bg-[#10B981]/15 text-[#34D399] font-semibold">
                    {rawParsed.method || 'GET'}
                  </span>
                  <span className="text-slate-100 break-all flex-1">{fullRawUrl}</span>
                  <span className="text-[11px] text-slate-500 shrink-0">{rawParsed.proto || 'HTTP/1.1'}</span>
                </div>

                {rawParsed.remoteAddr && (
                  <div className="flex items-center justify-between text-[12px] px-1">
                    <span className="text-slate-500">Remote Addr (TCP)</span>
                    <span className="font-mono text-slate-300">{rawParsed.remoteAddr}</span>
                  </div>
                )}
              </div>

              {/* Query Parameters */}
              <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-[#1E2638]">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#F59E0B]">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>GET-параметры ({queryEntries.length})</span>
                  </div>
                </div>

                {queryEntries.length === 0 ? (
                  <div className="text-[12px] text-slate-500 py-1">GET-параметры в ссылке не передавались</div>
                ) : (
                  <div className="divide-y divide-[#1E2638]/60">
                    {queryEntries.map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between gap-3 py-2 group">
                        <span className="font-mono text-[12px] text-[#FCD34D] shrink-0">{k}</span>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[12px] text-slate-200 break-all text-right">{v}</span>
                          <button
                            type="button"
                            onClick={() => copyText(`q-${k}`, v)}
                            title="Копировать значение"
                            className="p-1 rounded text-slate-500 hover:text-white hover:bg-[#1E2638] shrink-0 cursor-pointer"
                          >
                            {copiedKey === `q-${k}` ? (
                              <Check className="w-3.5 h-3.5 text-[#10B981]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Raw HTTP Headers */}
              <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E2638]">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#10B981]">
                    <Code2 className="w-3.5 h-3.5" />
                    <span>HTTP-заголовки ({totalHeadersCount})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        value={headerSearch}
                        onChange={(e) => setHeaderSearch(e.target.value)}
                        placeholder="Фильтр заголовков..."
                        className="h-7.5 w-44 pl-8 pr-2.5 rounded-lg bg-[#0A0D14] border border-[#1E2638] focus:border-[#3B82F6] text-[12px] text-white placeholder-slate-500 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('all-hdrs', allHeadersPlainText)}
                      className="inline-flex items-center gap-1.5 h-7.5 px-2.5 rounded-lg bg-[#161C2C] hover:bg-[#1E2638] border border-[#2C3752] text-[11.5px] text-slate-200 cursor-pointer"
                    >
                      {copiedKey === 'all-hdrs' ? (
                        <Check className="w-3 h-3 text-[#10B981]" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400" />
                      )}
                      <span>{copiedKey === 'all-hdrs' ? 'Скопировано' : 'Копировать все'}</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#1E2638]/60">
                  {headerEntries.length === 0 ? (
                    <div className="py-4 text-center text-[12px] text-slate-500">Заголовки не найдены</div>
                  ) : (
                    headerEntries.map(([k, v]) => {
                      const isKeyHeader = KEY_TRACKING_HEADERS.has(k.toLowerCase())
                      return (
                        <div
                          key={k}
                          className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 sm:gap-4 py-2.5 hover:bg-[#111622]/80 px-2 -mx-2 rounded-lg transition-colors"
                        >
                          <div className="flex items-center gap-2 shrink-0 sm:w-52">
                            <span
                              className={`font-mono text-[12px] break-all ${
                                isKeyHeader ? 'text-[#60A5FA] font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {k}
                            </span>
                          </div>
                          <div className="flex items-start justify-between sm:justify-end gap-2 flex-1 min-w-0">
                            <span className="font-mono text-[12px] text-slate-200 break-all sm:text-right">{v}</span>
                            <button
                              type="button"
                              onClick={() => copyText(`h-${k}`, v)}
                              title={`Копировать ${k}`}
                              className="p-1 rounded text-slate-500 hover:text-white hover:bg-[#1E2638] shrink-0 cursor-pointer"
                            >
                              {copiedKey === `h-${k}` ? (
                                <Check className="w-3.5 h-3.5 text-[#10B981]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
