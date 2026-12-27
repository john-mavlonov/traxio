import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Plus,
  Copy,
  Check,
  Code2,
  BarChart3,
  GripVertical,
  Filter,
  Pencil,
  Trash2,
  CopyPlus,
  ExternalLink,
  Settings,
  FlaskConical,
  RefreshCw,
} from 'lucide-react'
import type { Campaign, CampaignParameter, Stream, StreamType } from '../types/traxio'
import { buildTrackingUrl } from '../utils/url'
import { CustomSelect } from '../components/ui/CustomSelect'
import { NumberInput } from '../components/ui/NumberInput'
import { ConfirmDeleteModal } from '../components/ui/ConfirmDeleteModal'
import { api } from '../api/client'

interface CampaignDetailPageProps {
  campaign: Campaign
  domains: string[]
  sources: string[]
  onBack: () => void
  onUpdateCampaign: (patch: {
    name: string
    groupName: string
    alias: string
    domain: string
    source: string
    costModel: string
    costValue: number
    status: string
    smartChRedirect?: boolean
    parameters: CampaignParameter[]
  }) => void
  onDeleteCampaign: () => void
  onEditStream: (streamId: string) => void
  onAddStream: () => void
  onToggleStream: (streamId: string) => void
  onDeleteStream: (streamId: string) => void
  onCloneStream: (streamId: string) => void
  onReorderStreams: (streamIds: string[]) => void
  onRefresh: () => void
  onOpenReports: () => void
}

const STREAM_TYPE_META: Record<StreamType, { label: string; badgeClass: string }> = {
  forced: {
    label: 'Перехват',
    badgeClass: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/25',
  },
  regular: {
    label: 'Обычный',
    badgeClass: 'bg-[#3B82F6]/15 text-[#60A5FA] border-[#3B82F6]/25',
  },
  default: {
    label: 'Замыкающий',
    badgeClass: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
  },
}

function summarizeSchema(s: Stream): string {
  if (s.schemaType === 'action') {
    if (s.actionType === 'local_whitepage') {
      return s.landings[0] ? `Локальный White: ${s.landings[0].name}` : 'Локальный White Page'
    }
    if (s.actionType === 'show_404') return 'Показать 404 Not Found'
    if (s.actionType === 'show_html') return 'Показать HTML-код'
    return 'Ничего не делать'
  }
  if (s.schemaType === 'redirect') {
    return `302 Редирект → ${s.redirectUrl || 'URL не задан'}`
  }
  const lpCount = s.landings.length
  const ofCount = s.offers.length
  if (lpCount > 0 && ofCount > 0) {
    return `Лендинги (${lpCount}) → Офферы (${ofCount})`
  }
  if (ofCount > 0) return `Прямо на офферы (${ofCount})`
  return 'Схема не настроена'
}

export function CampaignDetailPage({
  campaign,
  domains,
  sources,
  onBack,
  onUpdateCampaign,
  onDeleteCampaign,
  onEditStream,
  onAddStream,
  onToggleStream,
  onDeleteStream,
  onCloneStream,
  onReorderStreams,
  onRefresh,
  onOpenReports,
}: CampaignDetailPageProps) {
  const [copied, setCopied] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [showIntegration, setShowIntegration] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showSimulator, setShowSimulator] = useState(false)
  const [simIP, setSimIP] = useState('172.58.142.88')
  const [simUA, setSimUA] = useState('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15')
  const [simSub1] = useState('fb_ad_01')
  const [simXRW, setSimXRW] = useState('')
  const [simResult, setSimResult] = useState<any | null>(null)
  const [simLoading, setSimLoading] = useState(false)
  const [dragStreamId, setDragStreamId] = useState<string | null>(null)
  const [deletingStream, setDeletingStream] = useState<Stream | null>(null)
  const [deletingCampaign, setDeletingCampaign] = useState(false)

  const [editName, setEditName] = useState(campaign.name)
  const [editGroup, setEditGroup] = useState(campaign.groupName || 'Общие')
  const [editAlias, setEditAlias] = useState(campaign.alias)
  const [editDomain, setEditDomain] = useState(campaign.domain || 'localhost')
  const [editSource, setEditSource] = useState(campaign.source || 'Facebook Ads')
  const [editCostModel, setEditCostModel] = useState('cpc')
  const [editCostValue, setEditCostValue] = useState(String((campaign as any).costValue ?? 0))
  const [editStatus, setEditStatus] = useState(campaign.status || 'active')
  const [editSmartCH, setEditSmartCH] = useState(Boolean(campaign.smartChRedirect))
  const [editParams, setEditParams] = useState<CampaignParameter[]>(
    Array.isArray(campaign.parameters) ? campaign.parameters : [],
  )

  useEffect(() => {
    setEditName(campaign.name)
    setEditGroup(campaign.groupName || 'Общие')
    setEditAlias(campaign.alias)
    setEditDomain(campaign.domain || 'localhost')
    setEditSource(campaign.source || 'Facebook Ads')
    setEditCostModel((campaign as any).costModel || 'cpc')
    setEditCostValue(String((campaign as any).costValue ?? 0))
    setEditStatus(campaign.status || 'active')
    setEditSmartCH(Boolean(campaign.smartChRedirect))
    setEditParams(Array.isArray(campaign.parameters) ? campaign.parameters : [])
  }, [campaign.id])

  const PARAM_SLOT_OPTIONS = [
    { value: 'sub_id_1', label: 'Sub ID 1', defaultParam: 's1' },
    { value: 'sub_id_2', label: 'Sub ID 2', defaultParam: 's2' },
    { value: 'sub_id_3', label: 'Sub ID 3', defaultParam: 's3' },
    { value: 'sub_id_4', label: 'Sub ID 4', defaultParam: 's4' },
    { value: 'sub_id_5', label: 'Sub ID 5', defaultParam: 's5' },
    { value: 'keyword', label: 'Keyword', defaultParam: 'keyword' },
    { value: 'site', label: 'Site / Источник', defaultParam: 'source' },
    { value: 'cost', label: 'Cost (цена клика)', defaultParam: 'cost' },
  ]

  const addParameterRow = () => {
    const used = new Set(editParams.map((p) => p.key))
    const nextSlot = PARAM_SLOT_OPTIONS.find((o) => !used.has(o.value)) || PARAM_SLOT_OPTIONS[0]
    setEditParams((prev) => [
      ...prev,
      { key: nextSlot.value, name: '', param: nextSlot.defaultParam, placeholder: '' },
    ])
  }

  const domainOpts = Array.from(new Set([window.location.host || 'localhost', campaign.domain, ...domains].filter(Boolean)))
  const sourceOpts = Array.from(new Set([campaign.source, ...sources, 'Facebook Ads', 'Google Ads', 'TikTok Ads', 'Прямой трафик'].filter(Boolean)))

  const trackingUrl = buildTrackingUrl(campaign.domain, campaign.alias, campaign.parameters)

  const handleCopy = () => {
    navigator.clipboard?.writeText(trackingUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center justify-center w-8.5 h-8.5 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2 text-[12px] text-slate-500">
              <button onClick={onBack} className="hover:text-slate-300 cursor-pointer">
                Кампании
              </button>
              <span>/</span>
              <span className="text-slate-300">{campaign.name}</span>
            </div>
            <h2 className="text-[18px] font-semibold text-white mt-0.5 flex items-center gap-2.5">
              {campaign.name}
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#10B981]/12 text-[#10B981]">
                Активна
              </span>
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1">
            <button
              onClick={handleCopy}
              className="flex items-center gap-2 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/50 font-mono text-[12px] text-slate-300 transition-colors cursor-pointer"
            >
              <span>{trackingUrl}</span>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#10B981]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500" />
              )}
            </button>
            <a
              href={trackingUrl}
              target="_blank"
              rel="noreferrer"
              title="Открыть трекинг-ссылку"
              className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/50 text-slate-400 hover:text-white transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          <button
            type="button"
            onClick={() => {
              setRefreshing(true)
              onRefresh()
              setTimeout(() => setRefreshing(false), 600)
            }}
            title="Обновить статистику кликов"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/60 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#60A5FA]' : ''}`} />
          </button>

          <button
            onClick={() => setShowSimulator((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border text-[12.5px] leading-none transition-colors cursor-pointer ${
              showSimulator
                ? 'bg-[#3B82F6]/15 border-[#3B82F6] text-[#60A5FA]'
                : 'bg-[#111622] border-[#1E2638] hover:border-[#2C3752] text-slate-200'
            }`}
          >
            <FlaskConical className="w-4 h-4" />
            <span>Симулятор</span>
          </button>

          <button
            onClick={() => setShowSettings((v) => !v)}
            className={`flex items-center gap-1.5 h-9 px-3 rounded-lg border text-[12.5px] transition-colors cursor-pointer ${
              showSettings
                ? 'bg-[#3B82F6]/15 border-[#3B82F6] text-[#60A5FA]'
                : 'bg-[#111622] border-[#1E2638] hover:border-[#2C3752] text-slate-200'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Настройки</span>
          </button>

          <button
            onClick={() => setShowIntegration((v) => !v)}
            className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-[12.5px] text-slate-200 transition-colors cursor-pointer"
          >
            <Code2 className="w-4 h-4 text-slate-400" />
            <span>Интеграция</span>
          </button>

          <button
            onClick={onOpenReports}
            className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-[12.5px] text-slate-200 transition-colors cursor-pointer"
          >
            <BarChart3 className="w-4 h-4 text-slate-400" />
            <span>Отчёт</span>
          </button>

          <button
            onClick={onAddStream}
            className="flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium shadow-[0_0_14px_rgba(59,130,246,0.28)] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Создать поток</span>
          </button>
        </div>
      </div>

      {/* Click Simulator (#22) */}
      {showSimulator && (
        <div className="bg-[#111622] border border-[#2C3752] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#1E2638] pb-3">
            <div>
              <h3 className="text-[14.5px] font-semibold text-white">Симулятор клика (тест фильтров и клоакинга)</h3>
              <p className="text-[11.5px] text-slate-500">
                Проверяет GeoIP, BotDB и все потоки без записи в статистику ClickHouse
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px]">
            <div className="space-y-1">
              <label className="text-slate-400 text-[12px]">IP-адрес</label>
              <input
                value={simIP}
                onChange={(e) => setSimIP(e.target.value)}
                spellCheck={false}
                className="w-full h-9 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-400 text-[12px]">User-Agent</label>
              <input
                value={simUA}
                onChange={(e) => setSimUA(e.target.value)}
                spellCheck={false}
                className="w-full h-9 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12px] text-white focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-400 text-[12px]">X-Requested-With</label>
              <div className="flex gap-2">
                <input
                  value={simXRW}
                  onChange={(e) => setSimXRW(e.target.value)}
                  spellCheck={false}
                  placeholder="com.facebook.katana"
                  className="flex-1 h-9 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12px] text-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={simLoading}
                  onClick={async () => {
                    setSimLoading(true)
                    try {
                      const r = await api.simulateClick(campaign.id, {
                        ip: simIP,
                        userAgent: simUA,
                        referer: '',
                        language: 'en-US',
                        subId1: simSub1,
                        xRequestedWith: simXRW,
                      })
                      setSimResult(r)
                    } finally {
                      setSimLoading(false)
                    }
                  }}
                  className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[12.5px] font-medium leading-none cursor-pointer shrink-0"
                >
                  {simLoading ? '...' : 'Проверить'}
                </button>
              </div>
            </div>
          </div>

          {simResult && (
            <div className="p-3.5 rounded-xl bg-[#0D121D] border border-[#1E2638] space-y-3 text-[12.5px]">
              <div className="flex flex-wrap items-center gap-3 text-slate-300">
                <span>
                  Гео: <b className="text-white font-mono">{simResult.detected?.Country} / {simResult.detected?.City}</b>
                </span>
                <span>
                  ISP: <b className="text-white">{simResult.detected?.ISP}</b>
                </span>
                <span>
                  Оператор: <b className="text-white">{simResult.detected?.MobileOperator === '__unknown__' ? 'Неизвестный' : simResult.detected?.MobileOperator}</b>
                </span>
                <span>
                  ОС: <b className="text-white">{simResult.detected?.OS} · {simResult.detected?.DeviceType}</b>
                </span>
                <span>
                  Бот: <b className={simResult.detected?.IsBot ? 'text-[#F59E0B]' : 'text-[#10B981]'}>{simResult.detected?.IsBot ? 'Да' : 'Нет'}</b>
                </span>
                <span>
                  Risk Score: <b className="font-mono text-[#60A5FA]">{simResult.detected?.RiskScore}/100</b>
                </span>
              </div>
              <div className="space-y-1.5">
                {(simResult.steps ?? []).map((st: any) => (
                  <div
                    key={st.streamId}
                    className={`flex items-center justify-between px-3 py-1.5 rounded-lg border ${
                      simResult.winner?.streamId === st.streamId
                        ? 'bg-[#10B981]/10 border-[#10B981]/35 text-white'
                        : 'bg-[#111622] border-[#1E2638] text-slate-400'
                    }`}
                  >
                    <span className="font-medium">{st.streamName}</span>
                    <span className="text-[11.5px]">{st.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Campaign Editor Panel (Keitaro-style) */}
      {showSettings && (
        <div className="bg-[#111622] border border-[#2C3752] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#1E2638] pb-3">
            <h3 className="text-[14.5px] font-semibold text-white">Настройки кампании</h3>
            <button
              type="button"
              onClick={() => setDeletingCampaign(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/30 text-[12px] text-[#FDA4AF] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Удалить кампанию
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-[13px]">
            <div className="space-y-1.5">
              <label className="text-slate-400">Название</label>
              <input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-slate-400">Группа</label>
              <input
                value={editGroup}
                onChange={(e) => setEditGroup(e.target.value)}
                placeholder="Общие, Nutra, Crypto..."
                className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-slate-400">Алиас (только латиница)</label>
              <input
                value={editAlias}
                onChange={(e) => setEditAlias(e.target.value.toLowerCase().replace(/[^a-z0-9_-]+/g, ''))}
                spellCheck={false}
                className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-slate-400">Домен</label>
              <CustomSelect
                value={editDomain}
                options={domainOpts.map((d) => ({ value: d, label: d }))}
                onChange={setEditDomain}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-slate-400">Источник трафика</label>
              <CustomSelect
                value={editSource}
                options={sourceOpts.map((s) => ({ value: s, label: s }))}
                onChange={setEditSource}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-slate-400">Модель / Цена ($)</label>
              <div className="grid grid-cols-2 gap-2">
                <CustomSelect
                  value={editCostModel}
                  options={[
                    { value: 'cpc', label: 'CPC' },
                    { value: 'cpm', label: 'CPM' },
                    { value: 'cpa', label: 'CPA' },
                  ]}
                  onChange={setEditCostModel}
                />
                <NumberInput
                  value={Number(editCostValue) || 0}
                  onChange={(val) => setEditCostValue(String(val))}
                  min={0}
                  step={0.01}
                  prefix="$"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-slate-400">Статус</label>
              <CustomSelect
                value={editStatus}
                options={[
                  { value: 'active', label: 'Активна' },
                  { value: 'paused', label: 'Пауза' },
                ]}
                onChange={(v) => setEditStatus(v as Campaign['status'])}
              />
            </div>
          </div>

          {/* Optional Smart 302 with Client Hints */}
          <div className="flex items-start justify-between gap-4 p-3.5 rounded-xl bg-[#0D121D] border border-[#1E2638]">
            <div className="space-y-0.5 min-w-0">
              <div className="text-[13px] font-medium text-white">
                Умный 302 с Client Hints (модель Android и версия ОС на 1-м визите)
              </div>
              <p className="text-[11.5px] text-slate-400 leading-relaxed">
                Для Chromium по HTTPS делает быстрый промежуточный 302 с <span className="font-mono text-slate-300">Accept-CH</span> без
                двойного учёта клика, чтобы получить точную модель телефона, реальную версию Android/Chrome и форм-фактор.
                iPhone/Safari, Firefox и повторные визиты проходят без доп. хопа.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={editSmartCH}
              onClick={() => setEditSmartCH((v) => !v)}
              className={`relative shrink-0 mt-0.5 inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                editSmartCH ? 'bg-[#3B82F6]' : 'bg-[#1E2638] border border-[#2C3752]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  editSmartCH ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Compact Campaign Parameters (only added items shown, + Add button) */}
          <div className="pt-3 border-t border-[#1E2638] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[13px] font-medium text-white">Параметры трекинга (URL)</div>
                <p className="text-[11.5px] text-slate-500">
                  По умолчанию автоматически ловятся <span className="font-mono text-slate-400">s1..s5</span>,{' '}
                  <span className="font-mono text-slate-400">sub_id_1..5</span> и{' '}
                  <span className="font-mono text-slate-400">keyword</span>. Добавьте свои, если нужно.
                </p>
              </div>
              <button
                type="button"
                onClick={addParameterRow}
                disabled={editParams.length >= PARAM_SLOT_OPTIONS.length}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-[#161C2C] hover:bg-[#1E2638] border border-[#2C3752] disabled:opacity-40 text-[12px] font-medium leading-none text-[#60A5FA] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить параметр</span>
              </button>
            </div>

            {editParams.length > 0 && (
              <div className="space-y-2.5">
                {editParams.map((p, idx) => (
                  <div
                    key={`${p.key}-${idx}`}
                    className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[160px_1fr_1fr_1fr_36px] gap-2.5 items-end xl:items-center p-3 rounded-xl bg-[#0D121D] border border-[#1E2638]"
                  >
                    <div className="min-w-0 space-y-1 xl:space-y-0">
                      <span className="xl:hidden block text-[11px] text-slate-500">Слот</span>
                      <CustomSelect
                        value={p.key}
                        options={PARAM_SLOT_OPTIONS.filter(
                          (o) => o.value === p.key || !editParams.some((other, oi) => oi !== idx && other.key === o.value),
                        ).map((o) => ({ value: o.value, label: o.label }))}
                        onChange={(val) =>
                          setEditParams((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, key: val } : item)),
                          )
                        }
                      />
                    </div>
                    <div className="min-w-0 space-y-1 xl:space-y-0">
                      <span className="xl:hidden block text-[11px] text-slate-500">Название</span>
                      <input
                        value={p.name}
                        onChange={(e) =>
                          setEditParams((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)),
                          )
                        }
                        placeholder="Название (напр. Канал)"
                        className="w-full min-w-0 h-10 sm:h-9.5 px-3 rounded-lg bg-[#0A0D14] border border-[#1E2638] focus:border-[#3B82F6] text-[12.5px] text-white placeholder-slate-500 focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0 space-y-1 xl:space-y-0">
                      <span className="xl:hidden block text-[11px] text-slate-500">URL-параметр</span>
                      <input
                        value={p.param}
                        onChange={(e) =>
                          setEditParams((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, param: e.target.value.replace(/[^a-zA-Z0-9_-]/g, '') }
                                : item,
                            ),
                          )
                        }
                        spellCheck={false}
                        placeholder="Параметр (напр. s1)"
                        className="w-full min-w-0 h-10 sm:h-9.5 px-3 rounded-lg bg-[#0A0D14] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12.5px] text-white placeholder-slate-500 focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0 space-y-1 xl:space-y-0">
                      <span className="xl:hidden block text-[11px] text-slate-500">Значение / макрос</span>
                      <input
                        value={p.placeholder}
                        onChange={(e) =>
                          setEditParams((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, placeholder: e.target.value } : item)),
                          )
                        }
                        spellCheck={false}
                        placeholder="Значение / {макрос}"
                        className="w-full min-w-0 h-10 sm:h-9.5 px-3 rounded-lg bg-[#0A0D14] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12.5px] text-white placeholder-slate-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex justify-end xl:justify-center sm:col-span-2 xl:col-span-1">
                      <button
                        type="button"
                        aria-label="Удалить параметр"
                        onClick={() => setEditParams((prev) => prev.filter((_, i) => i !== idx))}
                        title="Удалить параметр"
                        className="h-9 px-3 xl:px-0 xl:w-9 flex items-center justify-center gap-1.5 rounded-lg text-slate-400 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span className="xl:hidden text-[12px]">Удалить</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-[13px] text-slate-300 cursor-pointer"
            >
              Свернуть
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdateCampaign({
                  name: editName.trim() || campaign.name,
                  groupName: editGroup.trim() || 'Общие',
                  alias: editAlias.trim() || campaign.alias,
                  domain: editDomain,
                  source: editSource,
                  costModel: editCostModel,
                  costValue: parseFloat(editCostValue) || 0,
                  status: editStatus,
                  smartChRedirect: editSmartCH,
                  parameters: editParams.filter((p) => p.param.trim() !== ''),
                })
                setShowSettings(false)
              }}
              className="h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-[13px] font-medium text-white cursor-pointer"
            >
              Сохранить кампанию
            </button>
          </div>
        </div>
      )}

      {/* Integration Snippet Collapsible */}
      {showIntegration && (
        <div className="bg-[#111622] border border-[#2C3752] rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-white">
              Интеграция через PHP-клиент (без редиректа, как KClient)
            </span>
            <span className="text-[11.5px] text-slate-400">Токен кампании: {campaign.alias}_k9x2</span>
          </div>
          <pre className="p-3 rounded-lg bg-[#0A0D14] border border-[#1E2638] font-mono text-[12px] text-[#93C5FD] overflow-x-auto">
{`<?php
require_once 'traxio_client.php';
$client = new TraxioClient('https://${campaign.domain}/api/click', '${campaign.alias}_k9x2');
$client->execute();`}
          </pre>
        </div>
      )}

      {/* Streams List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[14px] font-semibold text-slate-200">
            Потоки кампании ({campaign.streams.length})
          </h3>
          <span className="text-[12px] text-slate-500">
            Порядок проверки: Перехватывающие → Обычные → Замыкающий
          </span>
        </div>

        {campaign.streams.length === 0 ? (
          <div className="bg-[#111622] border border-dashed border-[#2C3752] rounded-xl p-10 text-center space-y-3">
            <p className="text-[14px] text-slate-300">В этой кампании пока нет потоков</p>
            <button
              onClick={onAddStream}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Создать первый поток</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {campaign.streams.map((stream) => {
              const meta = STREAM_TYPE_META[stream.type]
              return (
                <div
                  key={stream.id}
                  draggable
                  onDragStart={() => setDragStreamId(stream.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (!dragStreamId || dragStreamId === stream.id) return
                    const ids = campaign.streams.map((s) => s.id)
                    const fromIdx = ids.indexOf(dragStreamId)
                    const toIdx = ids.indexOf(stream.id)
                    if (fromIdx < 0 || toIdx < 0) return
                    ids.splice(fromIdx, 1)
                    ids.splice(toIdx, 0, dragStreamId)
                    onReorderStreams(ids)
                    setDragStreamId(null)
                  }}
                  onClick={() => onEditStream(stream.id)}
                  className={`group bg-[#111622] border rounded-xl p-4 transition-all cursor-pointer ${
                    dragStreamId === stream.id
                      ? 'border-[#3B82F6] opacity-70'
                      : stream.active
                        ? 'border-[#1E2638] hover:border-[#3B82F6]/60'
                        : 'border-[#1E2638]/50 opacity-60 hover:opacity-85'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="mt-1 text-slate-600 group-hover:text-slate-400">
                        <GripVertical className="w-4 h-4" />
                      </div>
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold uppercase tracking-wide ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-[14.5px] font-semibold text-white group-hover:text-[#60A5FA] transition-colors">
                            {stream.name}
                          </span>
                          <span className="text-[12px] text-slate-500 font-mono">
                            • {summarizeSchema(stream)}
                          </span>
                        </div>

                        {/* Filter chips summary */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {stream.filters.length === 0 ? (
                            <span className="text-[12px] text-slate-500">
                              Без фильтров (весь оставшийся трафик)
                            </span>
                          ) : (
                            <>
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0D111A] border border-[#1E2638] text-[11px] font-mono text-[#60A5FA]">
                                <Filter className="w-3 h-3" />
                                {stream.filterRelation === 'AND' ? 'И' : 'ИЛИ'}
                              </span>
                              {stream.filters.map((f) => (
                                <span
                                  key={f.id}
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0A0D14] border border-[#1E2638] text-[12px] text-slate-300"
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      f.mode === 'accept' ? 'bg-[#10B981]' : 'bg-[#F43F5E]'
                                    }`}
                                  />
                                  <span className="text-slate-400">{f.label}:</span>
                                  <span className="text-slate-200 font-medium">
                                    {f.tags.length > 0 ? f.tags.join(', ') : f.value || '—'}
                                  </span>
                                </span>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right stats & controls */}
                    <div
                      className="flex items-center gap-4 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-[13px] text-slate-200">
                          {stream.clicks.toLocaleString('ru-RU')}{' '}
                          <span className="text-slate-500 text-[11.5px]">кликов</span>
                        </div>
                        {stream.leads > 0 && (
                          <div className="text-[11.5px] text-[#10B981]">
                            {stream.leads} лидов · ROI +{stream.roi.toFixed(1)}%
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => onEditStream(stream.id)}
                          title="Редактировать поток"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onCloneStream(stream.id)}
                          title="Клонировать поток"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] transition-colors cursor-pointer"
                        >
                          <CopyPlus className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeletingStream(stream)}
                          title="Удалить поток"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Toggle Active */}
                      <button
                        onClick={() => onToggleStream(stream.id)}
                        className={`relative inline-flex h-5.5 w-10 items-center rounded-full transition-colors cursor-pointer ${
                          stream.active ? 'bg-[#10B981]' : 'bg-[#1E2638]'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            stream.active ? 'translate-x-5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      <ConfirmDeleteModal
        open={Boolean(deletingStream)}
        title="Удалить поток?"
        description={`Поток «${deletingStream?.name ?? ''}» и все его фильтры будут удалены безвозвратно.`}
        onClose={() => setDeletingStream(null)}
        onConfirm={() => deletingStream && onDeleteStream(deletingStream.id)}
      />

      <ConfirmDeleteModal
        open={deletingCampaign}
        title="Удалить кампанию?"
        description={`Кампания «${campaign.name}» и все её потоки (${campaign.streams.length}) будут удалены безвозвратно.`}
        onClose={() => setDeletingCampaign(false)}
        onConfirm={onDeleteCampaign}
      />
    </div>
  )
}
