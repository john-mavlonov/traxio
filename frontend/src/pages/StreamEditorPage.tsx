import { useMemo, useRef, useState } from 'react'
import {
  Settings,
  GitBranch,
  Filter,
  Search,
  Plus,
  X,
  Bug,
  Shield,
  Flag,
  Smartphone,
  Tag,
  Globe,
  Clock,
  Sliders,
  ChevronDown,
  Trash2,
  History,
  RotateCcw,
} from 'lucide-react'
import { DialogShell } from '../components/ui/DialogShell'
import type {
  Campaign,
  FilterCatalogItem,
  FilterCategory,
  Stream,
  StreamFilter,
  StreamSchemaType,
  StreamType,
} from '../types/traxio'
import { FILTER_CATALOG } from '../data/mockData'
import { CustomSelect, MultiSelect, type SelectOption } from '../components/ui/CustomSelect'
import { NumberInput } from '../components/ui/NumberInput'
import { useHashTab } from '../hooks/useHashTab'
import { api } from '../api/client'

interface StreamEditorPageProps {
  campaign: Campaign
  stream: Stream
  dictionaries: Record<string, SelectOption[]>
  availableLandings: { id: string; name: string }[]
  availableOffers: { id: string; name: string }[]
  onAddDictionaryOption: (filterKey: string, option: SelectOption) => void
  onCancel: () => void
  onSave: (updated: Stream) => void
}

type EditorTab = 'general' | 'schema' | 'filters'

function getFilterIcon(key: string) {
  switch (key) {
    case 'bot':
      return Bug
    case 'proxy':
    case 'ip':
    case 'isp':
      return Shield
    case 'country':
    case 'region':
    case 'city':
      return Flag
    case 'device_type':
    case 'device_model':
    case 'os':
    case 'browser':
    case 'user_agent':
      return Smartphone
    case 'language':
    case 'connection_type':
      return Globe
    case 'schedule':
    case 'limit':
    case 'uniqueness':
      return Clock
    case 'sub_id_1':
    case 'sub_id_2':
    case 'parameter':
    case 'referrer':
    case 'empty_referrer':
      return Tag
    default:
      return Sliders
  }
}

const ACTION_OPTIONS: SelectOption[] = [
  { value: 'local_whitepage', label: 'Показать локальный White Page (без редиректа)' },
  { value: 'show_404', label: 'Показать ошибку 404 Not Found' },
  { value: 'show_html', label: 'Показать произвольный HTML' },
  { value: 'nothing', label: 'Ничего не делать (пустая страница)' },
]

const REDIRECT_MODE_OPTIONS: SelectOption[] = [
  { value: 'redirect_302', label: 'HTTP 302 (мгновенный редирект)' },
  { value: 'js_challenge', label: 'JS-проверка + авторедирект (антибот + точный fingerprint, ~100–200 мс)' },
  { value: 'meta_redirect', label: 'Meta-редирект (очистка Referer)' },
]

const PRELAND_PROTECTION_OPTIONS: SelectOption[] = [
  { value: 'redirect_302', label: 'Обычный преленд (ссылка {offer} сразу + фоновая JS-телеметрия)' },
  { value: 'js_preland', label: 'Скрывать оффер до JS-проверки (антибот в фоне, выдача ссылки после проверки)' },
]

interface JSChallengeConfig {
  fallbackLandingId: string
  failType: '' | 'landing' | 'offer' | 'url'
  failTarget: string
}

const JS_FAIL_TYPE_OPTIONS: SelectOption[] = [
  { value: '', label: 'Пустой экран (по умолчанию)' },
  { value: 'landing', label: 'Показать локальный White Page / Преленд' },
  { value: 'offer', label: 'Редирект на резервный оффер' },
  { value: 'url', label: 'Редирект на произвольный URL' },
]

function isJSChallengeMode(actionType?: string): boolean {
  return (
    actionType === 'js_challenge' ||
    Boolean(actionType?.startsWith('js_challenge:')) ||
    Boolean(actionType?.startsWith('js_challenge|'))
  )
}

function parseJSChallengeConfig(actionType?: string): JSChallengeConfig {
  const cfg: JSChallengeConfig = { fallbackLandingId: '', failType: '', failTarget: '' }
  if (!actionType) return cfg
  if (actionType.startsWith('js_challenge|')) {
    for (const part of actionType.slice('js_challenge|'.length).split('|')) {
      if (part.startsWith('fb=')) {
        cfg.fallbackLandingId = part.slice(3).trim()
      } else if (part.startsWith('fail=')) {
        const raw = part.slice(5)
        const idx = raw.indexOf(':')
        if (idx > 0) {
          const ft = raw.slice(0, idx).trim()
          let target = raw.slice(idx + 1).trim()
          if (ft === 'url') {
            try {
              target = decodeURIComponent(target)
            } catch {
              // keep raw
            }
          }
          if (ft === 'landing' || ft === 'offer' || ft === 'url') {
            cfg.failType = ft
            cfg.failTarget = target
          }
        }
      }
    }
    return cfg
  }
  if (actionType.startsWith('js_challenge:')) {
    cfg.fallbackLandingId = actionType.slice('js_challenge:'.length).trim()
  }
  return cfg
}

function buildJSChallengeActionType(cfg: JSChallengeConfig): Stream['actionType'] {
  const parts: string[] = []
  if (cfg.fallbackLandingId.trim()) {
    parts.push(`fb=${cfg.fallbackLandingId.trim()}`)
  }
  if (cfg.failType) {
    const encodedTarget =
      cfg.failType === 'url' ? encodeURIComponent(cfg.failTarget.trim()) : cfg.failTarget.trim()
    parts.push(`fail=${cfg.failType}:${encodedTarget}`)
  }
  if (parts.length === 0) return 'js_challenge'
  return `js_challenge|${parts.join('|')}` as Stream['actionType']
}

const UNIQUENESS_OPTIONS: SelectOption[] = [
  { value: 'campaign', label: 'По кампании (24 часа)' },
  { value: 'stream', label: 'По потоку (24 часа)' },
  { value: 'global', label: 'Глобально по всем кампаниям' },
]

const BOOLEAN_ONLY_FILTERS = new Set(['bot', 'proxy', 'spy_tools', 'empty_referrer', 'geo_lang_mismatch'])

export function StreamEditorPage({
  campaign,
  stream,
  dictionaries,
  availableLandings,
  availableOffers,
  onAddDictionaryOption,
  onCancel,
  onSave,
}: StreamEditorPageProps) {
  const [draft, setDraft] = useState<Stream>(() => structuredClone(stream))
  const [activeTab, setActiveTab] = useHashTab<EditorTab>('tab', 'filters', ['general', 'schema', 'filters'])
  const [filterSearch, setFilterSearch] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickLandingId, setPickLandingId] = useState<string>(() => availableLandings[0]?.id ?? '')
  const [pickOfferId, setPickOfferId] = useState<string>(() => availableOffers[0]?.id ?? '')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyItems, setHistoryItems] = useState<
    { id: string; actor: string; summary: string; createdAt: string; snapshot: Stream }[]
  >([])
  const [restoredNotice, setRestoredNotice] = useState<string | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const openHistory = () => {
    setHistoryOpen(true)
    setHistoryLoading(true)
    api
      .listStreamHistory(stream.id)
      .then((list) => setHistoryItems(Array.isArray(list) ? list : []))
      .catch(() => setHistoryItems([]))
      .finally(() => setHistoryLoading(false))
  }

  const groupedCatalog = useMemo(() => {
    const q = filterSearch.trim().toLowerCase()
    const filtered = FILTER_CATALOG.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q),
    )
    const groups: Partial<Record<FilterCategory, FilterCatalogItem[]>> = {}
    for (const item of filtered) {
      if (!groups[item.category]) groups[item.category] = []
      groups[item.category]!.push(item)
    }
    return groups
  }, [filterSearch])

  const handleAddFilter = (item: FilterCatalogItem) => {
    const newFilter: StreamFilter = {
      id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      key: item.key,
      label: item.label,
      mode: item.defaultMode ?? 'accept',
      value: item.defaultValue ?? '',
      tags: item.defaultTags ? [...item.defaultTags] : [],
    }
    setDraft((prev) => ({ ...prev, filters: [...prev.filters, newFilter] }))
    setFilterSearch('')
    setPickerOpen(false)
  }

  const updateFilter = (id: string, patch: Partial<StreamFilter>) => {
    setDraft((prev) => ({
      ...prev,
      filters: prev.filters.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }))
  }

  const removeFilter = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      filters: prev.filters.filter((f) => f.id !== id),
    }))
  }

  const typeBadge =
    draft.type === 'forced'
      ? { label: 'Перехват', cls: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30' }
      : draft.type === 'regular'
        ? { label: 'Обычный', cls: 'bg-[#3B82F6]/15 text-[#60A5FA] border-[#3B82F6]/25' }
        : { label: 'Замыкающий', cls: 'bg-slate-700/40 text-slate-300 border-slate-600/40' }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[14px] sm:text-[15px]">
          <button
            onClick={onCancel}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Кампании
          </button>
          <span className="text-slate-600">/</span>
          <button
            onClick={onCancel}
            className="text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {campaign.name}
          </button>
          <span className="text-slate-600">/</span>
          <span className="font-semibold text-white">{draft.name || `Поток #${draft.position}`}</span>
          <span
            className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${typeBadge.cls}`}
          >
            {typeBadge.label}
          </span>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={openHistory}
            title="История изменений потока"
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span className="hidden sm:inline">История</span>
          </button>
          <button
            onClick={onCancel}
            className="flex-1 sm:flex-none h-9 px-4 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-[13px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            Отмена
          </button>
          <button
            onClick={() => onSave(draft)}
            className="flex-1 sm:flex-none h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium shadow-[0_0_16px_rgba(59,130,246,0.3)] transition-colors cursor-pointer"
          >
            Сохранить
          </button>
        </div>
      </div>

      {restoredNotice && (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-[12.5px] text-[#34D399]">
          <span>{restoredNotice}</span>
          <button
            type="button"
            onClick={() => setRestoredNotice(null)}
            className="text-[#34D399]/70 hover:text-[#34D399] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Full-Width Card */}
      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-visible">
        {/* Horizontal Tabs */}
        <div className="flex items-center gap-1 px-3 sm:px-5 pt-2 border-b border-[#1E2638] overflow-x-auto">
          {[
            { id: 'general' as EditorTab, label: 'Основные', icon: Settings },
            { id: 'schema' as EditorTab, label: 'Схема', icon: GitBranch },
            { id: 'filters' as EditorTab, label: `Фильтры (${draft.filters.length})`, icon: Filter },
          ].map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex items-center gap-2 px-3.5 sm:px-4 py-3 text-[13px] sm:text-[13.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#3B82F6]' : 'text-slate-500'}`} />
                <span>{tab.label}</span>
                {tab.id === 'filters' && draft.filters.length > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6]" />
                )}
                {active && (
                  <span className="absolute bottom-0 left-2 right-2 h-[2px] rounded-t-full bg-[#3B82F6]" />
                )}
              </button>
            )
          })}
        </div>

        {/* TAB 1: GENERAL */}
        {activeTab === 'general' && (
          <div className="p-4 sm:p-6 max-w-3xl space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-slate-300">Название потока</label>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-[13.5px] text-white focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-slate-300">Тип потока</label>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#0D121D] border border-[#1E2638]">
                  {(
                    [
                      { id: 'forced', label: 'Перехват' },
                      { id: 'regular', label: 'Обычный' },
                      { id: 'default', label: 'Замыкающий' },
                    ] as { id: StreamType; label: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setDraft({ ...draft, type: t.id })}
                      className={`h-8 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                        draft.type === t.id
                          ? 'bg-[#3B82F6] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-slate-300">Вес потока</label>
                <NumberInput
                  value={draft.weight}
                  onChange={(val) => setDraft({ ...draft, weight: val })}
                  min={0}
                  max={100}
                  step={5}
                  suffix="%"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-slate-300">Состояние</label>
                <div className="flex items-center justify-between h-10 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638]">
                  <span className="text-[13px] text-slate-300">
                    {draft.active ? 'Поток активен' : 'Поток отключён'}
                  </span>
                  <button
                    onClick={() => setDraft({ ...draft, active: !draft.active })}
                    className={`relative inline-flex h-5.5 w-10 items-center rounded-full transition-colors cursor-pointer ${
                      draft.active ? 'bg-[#10B981]' : 'bg-[#1E2638]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        draft.active ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12.5px] font-medium text-slate-300">Комментарий</label>
              <textarea
                rows={3}
                value={draft.comment ?? ''}
                onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
                placeholder="Заметки по потоку или клоакингу..."
                className="w-full p-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-[13px] text-white placeholder-slate-500 focus:outline-none resize-none"
              />
            </div>
          </div>
        )}

        {/* TAB 2: SCHEMA */}
        {activeTab === 'schema' && (
          <div className="p-4 sm:p-6 space-y-6">
            <div className="space-y-2">
              <label className="text-[12.5px] font-medium text-slate-300">Тип схемы потока</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-2xl">
                {(
                  [
                    { id: 'landings_offers', title: 'Лендинги и офферы', desc: 'Сплит-тест с весами в %' },
                    { id: 'redirect', title: 'Прямой URL', desc: '302 / Meta / JS / CURL' },
                    { id: 'action', title: 'Действие / Клоака', desc: 'Локальный White, 404, HTML' },
                  ] as { id: StreamSchemaType; title: string; desc: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setDraft({ ...draft, schemaType: item.id })}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      draft.schemaType === item.id
                        ? 'bg-[#3B82F6]/10 border-[#3B82F6] text-white'
                        : 'bg-[#0D121D] border-[#1E2638] text-slate-300 hover:border-[#2C3752]'
                    }`}
                  >
                    <div className="text-[13.5px] font-semibold">{item.title}</div>
                    <div className="text-[11.5px] text-slate-400 mt-0.5">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {draft.schemaType === 'landings_offers' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-white">Лендинги</span>
                    <span className="text-[11px] text-slate-500">
                      Доступно: {availableLandings.length}
                    </span>
                  </div>

                  {availableLandings.length > 0 && (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <CustomSelect
                          searchable
                          value={
                            availableLandings.some((l) => l.id === pickLandingId)
                              ? pickLandingId
                              : (availableLandings[0]?.id ?? '')
                          }
                          options={availableLandings.map((l) => ({ value: l.id, label: l.name }))}
                          onChange={setPickLandingId}
                          placeholder="Выберите лендинг..."
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = availableLandings.some((l) => l.id === pickLandingId)
                            ? pickLandingId
                            : availableLandings[0]?.id
                          const chosen = availableLandings.find((l) => l.id === targetId)
                          if (!chosen) return
                          setDraft({
                            ...draft,
                            landings: [
                              ...draft.landings,
                              {
                                id: `sl-${Date.now()}`,
                                landingId: chosen.id,
                                name: chosen.name,
                                weight: draft.landings.length === 0 ? 100 : 50,
                              },
                            ],
                          })
                        }}
                        className="inline-flex items-center justify-center gap-1 h-9.5 px-3 rounded-lg bg-[#161C2C] hover:bg-[#1E2638] border border-[#2C3752] text-[12.5px] font-medium text-[#60A5FA] shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Добавить</span>
                      </button>
                    </div>
                  )}

                  {draft.landings.length === 0 ? (
                    <div className="text-[12.5px] text-slate-500 py-4 text-center">
                      Без лендинга (прямой переход на оффер)
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {draft.landings.map((lp) => (
                        <div
                          key={lp.id}
                          className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#111622] border border-[#1E2638]"
                        >
                          <div className="flex-1 min-w-[140px]">
                            <CustomSelect
                              searchable
                              value={lp.landingId}
                              options={availableLandings.map((l) => ({ value: l.id, label: l.name }))}
                              onChange={(newId) => {
                                const found = availableLandings.find((l) => l.id === newId)
                                if (!found) return
                                setDraft({
                                  ...draft,
                                  landings: draft.landings.map((x) =>
                                    x.id === lp.id ? { ...x, landingId: found.id, name: found.name } : x,
                                  ),
                                })
                              }}
                            />
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <NumberInput
                              size="sm"
                              value={lp.weight}
                              onChange={(val) =>
                                setDraft({
                                  ...draft,
                                  landings: draft.landings.map((x) =>
                                    x.id === lp.id ? { ...x, weight: val } : x,
                                  ),
                                })
                              }
                              min={0}
                              max={100}
                              step={5}
                              suffix="%"
                              className="w-32"
                            />
                            <button
                              type="button"
                              aria-label="Удалить лендинг"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  landings: draft.landings.filter((x) => x.id !== lp.id),
                                })
                              }
                              className="p-1.5 text-slate-500 hover:text-[#F43F5E] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#0D121D] border border-[#1E2638] rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-white">Офферы</span>
                    <span className="text-[11px] text-slate-500">
                      Доступно: {availableOffers.length}
                    </span>
                  </div>

                  {availableOffers.length > 0 && (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <CustomSelect
                          searchable
                          value={
                            availableOffers.some((o) => o.id === pickOfferId)
                              ? pickOfferId
                              : (availableOffers[0]?.id ?? '')
                          }
                          options={availableOffers.map((o) => ({ value: o.id, label: o.name }))}
                          onChange={setPickOfferId}
                          placeholder="Выберите оффер..."
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = availableOffers.some((o) => o.id === pickOfferId)
                            ? pickOfferId
                            : availableOffers[0]?.id
                          const chosen = availableOffers.find((o) => o.id === targetId)
                          if (!chosen) return
                          setDraft({
                            ...draft,
                            offers: [
                              ...draft.offers,
                              {
                                id: `so-${Date.now()}`,
                                offerId: chosen.id,
                                name: chosen.name,
                                weight: draft.offers.length === 0 ? 100 : 50,
                              },
                            ],
                          })
                        }}
                        className="inline-flex items-center justify-center gap-1 h-9.5 px-3 rounded-lg bg-[#161C2C] hover:bg-[#1E2638] border border-[#2C3752] text-[12.5px] font-medium text-[#60A5FA] shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Добавить</span>
                      </button>
                    </div>
                  )}

                  {draft.offers.length === 0 ? (
                    <div className="text-[12.5px] text-slate-500 py-4 text-center">
                      Добавьте один или несколько офферов для сплита
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {draft.offers.map((of) => (
                        <div
                          key={of.id}
                          className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#111622] border border-[#1E2638]"
                        >
                          <div className="flex-1 min-w-[140px]">
                            <CustomSelect
                              searchable
                              value={of.offerId}
                              options={availableOffers.map((o) => ({ value: o.id, label: o.name }))}
                              onChange={(newId) => {
                                const found = availableOffers.find((o) => o.id === newId)
                                if (!found) return
                                setDraft({
                                  ...draft,
                                  offers: draft.offers.map((x) =>
                                    x.id === of.id ? { ...x, offerId: found.id, name: found.name } : x,
                                  ),
                                })
                              }}
                            />
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <NumberInput
                              size="sm"
                              value={of.weight}
                              onChange={(val) =>
                                setDraft({
                                  ...draft,
                                  offers: draft.offers.map((x) =>
                                    x.id === of.id ? { ...x, weight: val } : x,
                                  ),
                                })
                              }
                              min={0}
                              max={100}
                              step={5}
                              suffix="%"
                              className="w-32"
                            />
                            <button
                              type="button"
                              aria-label="Удалить оффер"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  offers: draft.offers.filter((x) => x.id !== of.id),
                                })
                              }
                              className="p-1.5 text-slate-500 hover:text-[#F43F5E] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Redirect method selector when going directly to offers (no local landing) */}
                {draft.landings.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#0D121D] border border-[#1E2638] space-y-3 max-w-2xl">
                    <div className="space-y-1.5">
                      <label className="text-[12.5px] font-medium text-slate-300">Способ редиректа на оффер</label>
                      <CustomSelect
                        value={
                          isJSChallengeMode(draft.actionType)
                            ? 'js_challenge'
                            : REDIRECT_MODE_OPTIONS.some((o) => o.value === draft.actionType)
                              ? draft.actionType
                              : 'redirect_302'
                        }
                        options={REDIRECT_MODE_OPTIONS}
                        onChange={(val) =>
                          setDraft({ ...draft, actionType: val as Stream['actionType'] })
                        }
                      />
                    </div>
                    {isJSChallengeMode(draft.actionType) && (() => {
                      const jsCfg = parseJSChallengeConfig(draft.actionType)
                      return (
                        <>
                          <div className="space-y-1.5">
                            <label className="text-[12px] font-medium text-slate-400">
                              Фоллбек-преленд (показывается, если загрузка оффера дольше 1.8 сек)
                            </label>
                            <CustomSelect
                              value={jsCfg.fallbackLandingId}
                              options={[
                                { value: '', label: '— Стандартная кнопка «Продолжить →» —' },
                                ...availableLandings.map((l) => ({ value: l.id, label: l.name })),
                              ]}
                              onChange={(lpId) =>
                                setDraft({
                                  ...draft,
                                  actionType: buildJSChallengeActionType({ ...jsCfg, fallbackLandingId: lpId }),
                                })
                              }
                            />
                          </div>
                          <div className="space-y-2 pt-2 border-t border-[#1E2638]">
                            <label className="text-[12px] font-medium text-slate-400">
                              При провале JS-проверки (боты / headless / без JS)
                            </label>
                            <CustomSelect
                              value={jsCfg.failType}
                              options={JS_FAIL_TYPE_OPTIONS}
                              onChange={(ft) =>
                                setDraft({
                                  ...draft,
                                  actionType: buildJSChallengeActionType({
                                    ...jsCfg,
                                    failType: ft as JSChallengeConfig['failType'],
                                    failTarget: '',
                                  }),
                                })
                              }
                            />
                            {jsCfg.failType === 'landing' && (
                              <CustomSelect
                                value={jsCfg.failTarget}
                                options={[
                                  { value: '', label: '— Выберите локальный White Page / Преленд —' },
                                  ...availableLandings.map((l) => ({ value: l.id, label: l.name })),
                                ]}
                                onChange={(target) =>
                                  setDraft({
                                    ...draft,
                                    actionType: buildJSChallengeActionType({ ...jsCfg, failTarget: target }),
                                  })
                                }
                              />
                            )}
                            {jsCfg.failType === 'offer' && (
                              <CustomSelect
                                value={jsCfg.failTarget}
                                options={[
                                  { value: '', label: '— Выберите резервный оффер —' },
                                  ...availableOffers.map((o) => ({ value: o.id, label: o.name })),
                                ]}
                                onChange={(target) =>
                                  setDraft({
                                    ...draft,
                                    actionType: buildJSChallengeActionType({ ...jsCfg, failTarget: target }),
                                  })
                                }
                              />
                            )}
                            {jsCfg.failType === 'url' && (
                              <input
                                type="text"
                                value={jsCfg.failTarget}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    actionType: buildJSChallengeActionType({ ...jsCfg, failTarget: e.target.value }),
                                  })
                                }
                                placeholder="https://example.com/white-page (поддерживаются {subid}, {sub_id_1})"
                                className="w-full h-9 px-3 rounded-lg bg-[#111622] border border-[#2C3752] text-[12.5px] text-white placeholder-slate-500 focus:outline-none focus:border-[#3B82F6]"
                              />
                            )}
                          </div>
                          <p className="text-[11.5px] text-[#93C5FD]/90 leading-relaxed">
                            На быстром интернете живой пользователь мгновенно улетает на оффер (~100–200 мс).
                            Если загрузка дольше 1.8 сек — показывается фоллбек-преленд. Боты и headless-браузеры
                            никогда не получают основной оффер и уходят по выбранному выше правилу.
                          </p>
                        </>
                      )
                    })()}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#0D121D] border border-[#1E2638] space-y-2 max-w-2xl">
                    <label className="text-[12.5px] font-medium text-slate-300">Защита оффера на преленде</label>
                    <CustomSelect
                      value={draft.actionType === 'js_preland' ? 'js_preland' : 'redirect_302'}
                      options={PRELAND_PROTECTION_OPTIONS}
                      onChange={(val) =>
                        setDraft({ ...draft, actionType: val as Stream['actionType'] })
                      }
                    />
                    {draft.actionType === 'js_preland' && (
                      <p className="text-[11.5px] text-[#93C5FD]/90 leading-relaxed">
                        Преленд открывается мгновенно (0 мс), а ссылка на оффер полностью скрыта из HTML (`href=&quot;#&quot;`).
                        JS в фоне собирает GPU/модель/экран/часовой пояс/Canvas и подставляет реальную ссылку на кнопки
                        `{'{offer}'}` только живым пользователям.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {draft.schemaType === 'redirect' && (
              <div className="max-w-2xl space-y-4">
                <div className="space-y-2">
                  <label className="text-[12.5px] font-medium text-slate-300">URL назначения</label>
                  <input
                    value={draft.redirectUrl ?? ''}
                    onChange={(e) => setDraft({ ...draft, redirectUrl: e.target.value })}
                    spellCheck={false}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    placeholder="https://offer-link.com/?subid={subid}&country={country}"
                    className="w-full h-10 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[13px] text-white focus:outline-none"
                  />
                  <p className="text-[11.5px] text-slate-500">
                    Доступные макросы: {'{subid}'}, {'{country}'}, {'{sub_id_1}'}, {'{keyword}'}, {'{campaign_id}'}
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[12.5px] font-medium text-slate-300">Способ редиректа</label>
                    <CustomSelect
                      value={
                        isJSChallengeMode(draft.actionType)
                          ? 'js_challenge'
                          : REDIRECT_MODE_OPTIONS.some((o) => o.value === draft.actionType)
                            ? draft.actionType
                            : 'redirect_302'
                      }
                      options={REDIRECT_MODE_OPTIONS}
                      onChange={(val) =>
                        setDraft({ ...draft, actionType: val as Stream['actionType'] })
                      }
                    />
                  </div>
                  {isJSChallengeMode(draft.actionType) && (() => {
                    const jsCfg = parseJSChallengeConfig(draft.actionType)
                    return (
                      <>
                        <div className="space-y-1.5">
                          <label className="text-[12px] font-medium text-slate-400">
                            Фоллбек-преленд (если загрузка дольше 1.8 сек)
                          </label>
                          <CustomSelect
                            value={jsCfg.fallbackLandingId}
                            options={[
                              { value: '', label: '— Стандартная кнопка «Продолжить →» —' },
                              ...availableLandings.map((l) => ({ value: l.id, label: l.name })),
                            ]}
                            onChange={(lpId) =>
                              setDraft({
                                ...draft,
                                actionType: buildJSChallengeActionType({ ...jsCfg, fallbackLandingId: lpId }),
                              })
                            }
                          />
                        </div>
                        <div className="space-y-2 pt-2 border-t border-[#1E2638]">
                          <label className="text-[12px] font-medium text-slate-400">
                            При провале JS-проверки (боты / headless / без JS)
                          </label>
                          <CustomSelect
                            value={jsCfg.failType}
                            options={JS_FAIL_TYPE_OPTIONS}
                            onChange={(ft) =>
                              setDraft({
                                ...draft,
                                actionType: buildJSChallengeActionType({
                                  ...jsCfg,
                                  failType: ft as JSChallengeConfig['failType'],
                                  failTarget: '',
                                }),
                              })
                            }
                          />
                          {jsCfg.failType === 'landing' && (
                            <CustomSelect
                              value={jsCfg.failTarget}
                              options={[
                                { value: '', label: '— Выберите локальный White Page / Преленд —' },
                                ...availableLandings.map((l) => ({ value: l.id, label: l.name })),
                              ]}
                              onChange={(target) =>
                                setDraft({
                                  ...draft,
                                  actionType: buildJSChallengeActionType({ ...jsCfg, failTarget: target }),
                                })
                              }
                            />
                          )}
                          {jsCfg.failType === 'offer' && (
                            <CustomSelect
                              value={jsCfg.failTarget}
                              options={[
                                { value: '', label: '— Выберите резервный оффер —' },
                                ...availableOffers.map((o) => ({ value: o.id, label: o.name })),
                              ]}
                              onChange={(target) =>
                                setDraft({
                                  ...draft,
                                  actionType: buildJSChallengeActionType({ ...jsCfg, failTarget: target }),
                                })
                              }
                            />
                          )}
                          {jsCfg.failType === 'url' && (
                            <input
                              type="text"
                              value={jsCfg.failTarget}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  actionType: buildJSChallengeActionType({ ...jsCfg, failTarget: e.target.value }),
                                })
                              }
                              placeholder="https://example.com/white-page (поддерживаются {subid}, {sub_id_1})"
                              className="w-full h-9 px-3 rounded-lg bg-[#111622] border border-[#2C3752] text-[12.5px] text-white placeholder-slate-500 focus:outline-none focus:border-[#3B82F6]"
                            />
                          )}
                        </div>
                        <p className="text-[11.5px] text-[#93C5FD]/90 leading-relaxed">
                          Быстрый авторедирект (~100–200 мс) + автоматический показ выбранного преленда при задержке &gt; 1.8 сек.
                          Боты без JS и headless-браузеры уходят по выбранному выше правилу.
                        </p>
                      </>
                    )
                  })()}
                </div>
              </div>
            )}

            {draft.schemaType === 'action' && (
              <div className="max-w-2xl space-y-3">
                <div className="space-y-2">
                  <label className="text-[12.5px] font-medium text-slate-300">Выберите действие</label>
                  <CustomSelect
                    value={draft.actionType}
                    options={ACTION_OPTIONS}
                    onChange={(val) =>
                      setDraft({ ...draft, actionType: val as Stream['actionType'] })
                    }
                  />
                </div>
                {draft.actionType === 'show_html' && (
                  <div className="space-y-1.5">
                    <label className="text-[12.5px] font-medium text-slate-300">Произвольный HTML-код</label>
                    <textarea
                      rows={6}
                      value={draft.redirectUrl ?? ''}
                      onChange={(e) => setDraft({ ...draft, redirectUrl: e.target.value })}
                      placeholder="<!doctype html><html><body><h1>Страница недоступна</h1></body></html>"
                      className="w-full p-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12px] text-slate-200 placeholder-slate-600 focus:outline-none"
                    />
                    <p className="text-[11.5px] text-slate-500">
                      Поддерживаются макросы: {'{subid}'}, {'{country}'}, {'{city}'}, {'{sub_id_1}'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: FILTERS (Dynamic Keitaro builder with searchable lists, Unknown, and Custom Save) */}
        {activeTab === 'filters' && (
          <div className="p-4 sm:p-6 space-y-4">
            {/* Filters Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="text-[13px] text-slate-400">Связка:</span>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0A0D14] border border-[#1E2638]">
                  <button
                    onClick={() => setDraft({ ...draft, filterRelation: 'AND' })}
                    className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-colors cursor-pointer ${
                      draft.filterRelation === 'AND'
                        ? 'bg-[#3B82F6] text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    И (все)
                  </button>
                  <button
                    onClick={() => setDraft({ ...draft, filterRelation: 'OR' })}
                    className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-colors cursor-pointer ${
                      draft.filterRelation === 'OR'
                        ? 'bg-[#3B82F6] text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ИЛИ (любой)
                  </button>
                </div>
              </div>

              <div className="relative flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:flex-none">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    value={filterSearch}
                    onFocus={() => setPickerOpen(true)}
                    onChange={(e) => {
                      setFilterSearch(e.target.value)
                      setPickerOpen(true)
                    }}
                    placeholder="Выбрать фильтр..."
                    className="w-full sm:w-64 h-9 pl-8 pr-8 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-[13px] text-white placeholder-slate-500 focus:outline-none"
                  />
                  <ChevronDown
                    onClick={() => setPickerOpen((v) => !v)}
                    className="w-4 h-4 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  />

                  {pickerOpen && (
                    <div className="absolute left-0 right-0 sm:left-auto sm:right-0 mt-1.5 sm:w-[360px] max-h-[340px] overflow-y-auto bg-[#0D111A] border border-[#2C3752] rounded-xl shadow-2xl z-40 p-2 space-y-2">
                      {Object.keys(groupedCatalog).length === 0 ? (
                        <div className="px-3 py-4 text-center text-[12.5px] text-slate-500">
                          Фильтр не найден
                        </div>
                      ) : (
                        (Object.entries(groupedCatalog) as [FilterCategory, FilterCatalogItem[]][]).map(
                          ([category, items]) => (
                            <div key={category}>
                              <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                                {category}
                              </div>
                              <div className="space-y-0.5">
                                {items.map((item) => {
                                  const Icon = getFilterIcon(item.key)
                                  return (
                                    <button
                                      key={item.key}
                                      onClick={() => handleAddFilter(item)}
                                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#1A2234] text-left transition-colors cursor-pointer"
                                    >
                                      <span className="flex items-center gap-2 text-[13px] text-slate-200">
                                        <Icon className="w-3.5 h-3.5 text-[#3B82F6]" />
                                        <span>{item.label}</span>
                                      </span>
                                      <Plus className="w-3.5 h-3.5 text-slate-500" />
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          ),
                        )
                      )}
                      <div className="pt-1 border-t border-[#1E2638] flex justify-end">
                        <button
                          onClick={() => setPickerOpen(false)}
                          className="px-2.5 py-1 text-[11.5px] text-slate-400 hover:text-white cursor-pointer"
                        >
                          Закрыть
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    setPickerOpen((v) => !v)
                    searchInputRef.current?.focus()
                  }}
                  className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#3B82F6]/12 border border-[#3B82F6]/50 hover:bg-[#3B82F6]/20 text-[#60A5FA] text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">Добавить фильтр</span>
                  <span className="sm:hidden">Фильтр</span>
                </button>
              </div>
            </div>

            {/* Filter Rows */}
            <div className="space-y-2.5">
              {draft.filters.length === 0 ? (
                <div className="py-10 text-center bg-[#0D121D] border border-[#1E2638] rounded-xl text-[13px] text-slate-400 px-4">
                  Фильтры не добавлены — поток принимает весь трафик. Нажмите{' '}
                  <button
                    onClick={() => {
                      setPickerOpen(true)
                      searchInputRef.current?.focus()
                    }}
                    className="text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    + Добавить фильтр
                  </button>
                  , чтобы настроить условия.
                </div>
              ) : (
                draft.filters.map((filter) => {
                  const catalogItem = FILTER_CATALOG.find((c) => c.key === filter.key)
                  const Icon = getFilterIcon(filter.key)
                  const dictOptions = dictionaries[filter.key]
                  const isListFilter = Boolean(dictOptions && catalogItem?.kind === 'tags')

                  return (
                    <div
                      key={filter.id}
                      className="flex flex-col xl:flex-row xl:items-center gap-3 px-3.5 sm:px-4 py-3 rounded-xl bg-[#0D121D] border border-[#1E2638] hover:border-[#2C3752] transition-colors"
                    >
                      {/* Top mobile/tablet row: Label + Mode + Delete */}
                      <div className="flex items-center justify-between xl:contents gap-2">
                        <div className="flex items-center gap-2.5 xl:w-44 shrink-0 min-w-0">
                          <Icon className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="text-[13.5px] font-medium text-slate-100 truncate">
                            {filter.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0A0D14] border border-[#1E2638]">
                            <button
                              type="button"
                              onClick={() => updateFilter(filter.id, { mode: 'accept' })}
                              className={`px-3 py-1.5 xl:py-1 rounded-md text-[12px] font-semibold transition-colors cursor-pointer ${
                                filter.mode === 'accept'
                                  ? 'bg-[#10B981] text-[#052E16]'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Да
                            </button>
                            <button
                              type="button"
                              onClick={() => updateFilter(filter.id, { mode: 'reject' })}
                              className={`px-3 py-1.5 xl:py-1 rounded-md text-[12px] font-semibold transition-colors cursor-pointer ${
                                filter.mode === 'reject'
                                  ? 'bg-[#F43F5E] text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Нет
                            </button>
                          </div>

                          <button
                            type="button"
                            aria-label="Удалить фильтр"
                            onClick={() => removeFilter(filter.id)}
                            title="Удалить фильтр"
                            className="xl:hidden w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Value Area */}
                      <div className="flex-1 min-w-0">
                        {BOOLEAN_ONLY_FILTERS.has(filter.key) ? (
                          <div className="hidden xl:block" />
                        ) : filter.key === 'uniqueness' ? (
                          <CustomSelect
                            value={
                              UNIQUENESS_OPTIONS.some((o) => o.value === filter.value)
                                ? filter.value
                                : 'campaign'
                            }
                            options={UNIQUENESS_OPTIONS}
                            onChange={(val) => updateFilter(filter.id, { value: val })}
                            className="max-w-sm"
                          />
                        ) : isListFilter ? (
                          <MultiSelect
                            values={filter.tags}
                            options={dictOptions}
                            onChange={(tags) => updateFilter(filter.id, { tags })}
                            placeholder={
                              filter.key === 'region' || filter.key === 'city'
                                ? 'Поиск по всем странам (на русском или английском)...'
                                : catalogItem?.placeholder || 'Выберите из списка...'
                            }
                            allowCustomAdd
                            customAddLabel={`Добавить свой вариант в «${filter.label}»`}
                            onAddCustomOption={(opt) => onAddDictionaryOption(filter.key, opt)}
                            onAsyncSearch={
                              filter.key === 'region' || filter.key === 'city'
                                ? async (q) => {
                                    const res = await api.searchGeoDictionary(
                                      filter.key as 'region' | 'city',
                                      q,
                                    )
                                    return res.items || []
                                  }
                                : filter.key === 'device_model'
                                  ? async (q) => {
                                      const res = await api.searchDeviceDictionary(q)
                                      return res.items || []
                                    }
                                  : undefined
                            }
                          />
                        ) : (
                          <div>
                            <input
                              value={filter.value}
                              onChange={(e) => updateFilter(filter.id, { value: e.target.value })}
                              placeholder={catalogItem?.placeholder || 'Введите значение...'}
                              className="w-full h-10 px-3 rounded-lg bg-[#111622] border border-[#1E2638] focus:border-[#3B82F6] text-[13px] text-slate-200 placeholder-slate-500 focus:outline-none font-mono"
                            />
                            {catalogItem?.hint && (
                              <div className="mt-1 text-[11px] text-slate-500">{catalogItem.hint}</div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Desktop Remove */}
                      <button
                        type="button"
                        aria-label="Удалить фильтр"
                        onClick={() => removeFilter(filter.id)}
                        title="Удалить фильтр"
                        className="hidden xl:flex p-1.5 rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 transition-colors cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )
                })
              )}
            </div>

            {/* Bottom Dashed Add Button */}
            <button
              onClick={() => {
                setPickerOpen(true)
                searchInputRef.current?.focus()
              }}
              className="w-full flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-xl border border-dashed border-[#2C3752] hover:border-[#3B82F6]/60 bg-[#0D121D]/50 hover:bg-[#3B82F6]/5 text-[12.5px] sm:text-[13px] text-slate-400 hover:text-[#60A5FA] transition-colors cursor-pointer text-center"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Добавить ещё фильтр (Страна, Город, Модель телефона, ОС, IP, Sub ID...)</span>
            </button>
          </div>
        )}
      </div>

      <DialogShell
        open={historyOpen}
        title="История изменений потока"
        headerIcon={<History className="w-4 h-4 text-[#60A5FA]" />}
        onClose={() => setHistoryOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <div className="text-[11.5px] text-slate-500 mb-3">
          Сохраняется автоматически при каждом изменении (до 30 версий)
        </div>

        <div className="space-y-2.5">
          {historyLoading ? (
            <div className="py-10 text-center text-[13px] text-slate-500">Загрузка истории...</div>
          ) : historyItems.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-slate-500">
              История пока пуста — снимки появятся после следующего сохранения потока
            </div>
          ) : (
            historyItems.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0D121D] border border-[#1E2638] hover:border-[#2C3752] transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                    <span className="font-mono text-slate-400">{h.createdAt}</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#161C2C] text-slate-300 font-mono text-[10.5px]">
                      {h.actor}
                    </span>
                  </div>
                  <div className="text-[12.5px] text-slate-200">{h.summary || 'Изменение параметров потока'}</div>
                  <div className="text-[11px] text-slate-500">
                    До изменения: фильтров {h.snapshot.filters?.length ?? 0} · офферов {h.snapshot.offers?.length ?? 0} · лендингов {h.snapshot.landings?.length ?? 0} · вес {h.snapshot.weight}%
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDraft({
                      ...structuredClone(h.snapshot),
                      id: draft.id,
                    })
                    setRestoredNotice(
                      `Загружена версия от ${h.createdAt}. Проверьте настройки и нажмите «Сохранить» для применения.`,
                    )
                    setHistoryOpen(false)
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#161C2C] hover:bg-[#3B82F6] border border-[#2C3752] hover:border-[#3B82F6] text-[12px] text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Восстановить</span>
                </button>
              </div>
            ))
          )}
        </div>
      </DialogShell>
    </div>
  )
}
