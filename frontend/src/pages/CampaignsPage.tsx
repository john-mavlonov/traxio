import { useState } from 'react'
import { Plus, Search, Copy, Check, ArrowRight, Layers, ShieldCheck, Settings2, ExternalLink, DollarSign, ArrowUp, ArrowDown } from 'lucide-react'
import type { Campaign } from '../types/traxio'
import {
  ColumnsSelectorModal,
  useTableColumns,
  type ColumnDef,
} from '../components/ui/ColumnsSelectorModal'
import { CustomSelect } from '../components/ui/CustomSelect'
import { NumberInput } from '../components/ui/NumberInput'
import { DialogShell } from '../components/ui/DialogShell'
import { buildTrackingUrl } from '../utils/url'
import { KEITARO_STAT_COLUMNS, getKeitaroStatNumeric, renderKeitaroStatCell } from '../utils/keitaroColumns'
import { api } from '../api/client'
import { TruncatedCell, TableHeaderLabel } from '../components/ui/TruncatedCell'
import { ColumnResizeHandle, useColumnWidths } from '../hooks/useColumnWidths'

interface CampaignsPageProps {
  campaigns: Campaign[]
  onOpenCampaign: (campaignId: string) => void
  onCreateCampaign: () => void
  onRefresh: () => void
  onNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void
}

const CAMPAIGN_COLUMNS: ColumnDef[] = [
  { id: 'group', label: 'Группа', align: 'left' },
  { id: 'link', label: 'Трекинг-ссылка', align: 'left' },
  { id: 'domain', label: 'Домен', align: 'left' },
  { id: 'source', label: 'Источник', align: 'left' },
  { id: 'flows', label: 'Потоки', align: 'center' },
  ...KEITARO_STAT_COLUMNS,
]

const DEFAULT_CAMPAIGN_COLS = ['link', 'flows', 'clicks', 'bots_pct', 'conversions', 'cr', 'profit', 'roi']

export function CampaignsPage({ campaigns, onOpenCampaign, onCreateCampaign, onRefresh, onNotify }: CampaignsPageProps) {
  const [search, setSearch] = useState('')
  const [groupFilter, setGroupFilter] = useState('all')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [colsOpen, setColsOpen] = useState(false)
  const [costModalOpen, setCostModalOpen] = useState(false)
  const campColWidths = useColumnWidths('traxio_colw_campaigns', {
    name: 220,
    group: 130,
    link: 240,
    domain: 170,
    source: 150,
  })
  const [costCampId, setCostCampId] = useState('')
  const [costAmount, setCostAmount] = useState('50')
  const [costSub1, setCostSub1] = useState('')
  const [selectedCols, setSelectedCols] = useTableColumns('traxio_cols_campaigns_v1', DEFAULT_CAMPAIGN_COLS)

  const handleSaveCosts = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetId = costCampId || campaigns[0]?.id
    if (!targetId) return
    const today = new Date().toISOString().slice(0, 10)
    try {
      const res = await api.updateCosts({
        campaignId: targetId,
        from: today,
        to: today,
        totalCost: parseFloat(costAmount) || 0,
        subId1: costSub1.trim() || undefined,
      })
      setCostModalOpen(false)
      onRefresh()
      onNotify(`Расход распределён на ${res.clicks} кликов (CPC $${res.cpc.toFixed(3)})`, 'success')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ошибка обновления расхода', 'error')
    }
  }

  const colMap = new Map(CAMPAIGN_COLUMNS.map((c) => [c.id, c]))

  const groupOptions = [
    { value: 'all', label: 'Все группы' },
    ...Array.from(new Set(campaigns.map((c) => c.groupName || 'Общие'))).map((g) => ({ value: g, label: g })),
  ]

  const filtered = campaigns.filter(
    (c) =>
      (groupFilter === 'all' || (c.groupName || 'Общие') === groupFilter) &&
      (c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.domain.toLowerCase().includes(search.toLowerCase()) ||
        c.source.toLowerCase().includes(search.toLowerCase()) ||
        (c.groupName || '').toLowerCase().includes(search.toLowerCase())),
  )

  const [sortCol, setSortCol] = useState<string>('clicks')
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')

  const toggleSort = (colId: string) => {
    if (sortCol === colId) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortCol(colId)
      setSortDir(colId === 'name' || colId === 'group' || colId === 'domain' || colId === 'source' ? 'asc' : 'desc')
    }
  }

  const copyLink = (e: React.MouseEvent, c: Campaign) => {
    e.stopPropagation()
    navigator.clipboard?.writeText(buildTrackingUrl(c.domain, c.alias, c.parameters))
    setCopiedId(c.id)
    setTimeout(() => setCopiedId(null), 1500)
  }

  const renderCell = (colId: string, c: Campaign) => {
    switch (colId) {
      case 'group':
        return <TruncatedCell text={c.groupName || 'Общие'} maxWidth={campColWidths.getWidth('group', 130)} className="text-slate-300" />
      case 'domain':
        return <TruncatedCell text={c.domain} maxWidth={campColWidths.getWidth('domain', 170)} mono className="text-[12px] text-slate-400" />
      case 'link': {
        const url = buildTrackingUrl(c.domain, c.alias, c.parameters)
        const linkW = campColWidths.getWidth('link', 240) ?? 240
        return (
          <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={(e) => copyLink(e, c)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0A0D14] border border-[#1E2638] hover:border-[#3B82F6]/50 font-mono text-[12px] text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <TruncatedCell text={url} maxWidth={Math.max(80, linkW - 64)} mono />
              {copiedId === c.id ? (
                <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
            </button>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              title="Открыть ссылку в новой вкладке"
              className="p-1.5 rounded-md bg-[#0A0D14] border border-[#1E2638] hover:border-[#3B82F6]/50 text-slate-400 hover:text-white"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )
      }
      case 'source':
        return <TruncatedCell text={c.source} maxWidth={campColWidths.getWidth('source', 150)} className="text-slate-300" />
      case 'flows':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0D111A] border border-[#1E2638] text-[12px] font-mono text-slate-300">
            <Layers className="w-3 h-3 text-slate-500" />
            {c.streams.length}
          </span>
        )
      default:
        return renderKeitaroStatCell(colId, c)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[190px] max-w-sm">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Фильтр по названию, домену, группе..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#111622] border border-[#1E2638] focus:border-[#3B82F6] text-[13px] text-white placeholder-slate-500 focus:outline-none transition-colors"
            />
          </div>
          <div className="w-44">
            <CustomSelect value={groupFilter} options={groupOptions} onChange={setGroupFilter} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCostCampId(campaigns[0]?.id ?? '')
              setCostModalOpen(true)
            }}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] leading-none text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <DollarSign className="w-3.5 h-3.5 text-[#10B981]" />
            <span className="hidden sm:inline leading-none">Расходы</span>
          </button>

          <button
            type="button"
            onClick={() => setColsOpen(true)}
            title="Настроить колонки таблицы"
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] leading-none text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Settings2 className="w-4 h-4 text-[#60A5FA]" />
            <span className="hidden sm:inline leading-none">Колонки</span>
          </button>

          <button
            onClick={onCreateCampaign}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium leading-none transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span className="leading-none">Создать кампанию</span>
          </button>
        </div>
      </div>

      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className={campColWidths.getTableClass('text-left border-collapse')}>
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                <th
                  onClick={() => toggleSort('name')}
                  style={campColWidths.getColStyle('name', 220)}
                  className={`sticky left-0 z-10 overflow-hidden bg-[#0E131F] border-r border-[#1E2638]/70 py-3 px-4 whitespace-nowrap cursor-pointer select-none transition-colors ${
                    sortCol === 'name' ? 'text-white' : 'hover:text-slate-200'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 max-w-full">
                    <TableHeaderLabel label="Кампания" />
                    {sortCol === 'name' &&
                      (sortDir === 'desc' ? (
                        <ArrowDown className="w-3 h-3 text-[#60A5FA] shrink-0" />
                      ) : (
                        <ArrowUp className="w-3 h-3 text-[#60A5FA] shrink-0" />
                      ))}
                  </span>
                  <ColumnResizeHandle
                    colId="name"
                    currentWidth={campColWidths.getWidth('name', 220)}
                    onResize={campColWidths.setWidth}
                    onReset={campColWidths.resetWidth}
                    onFreeze={campColWidths.freezeWidths}
                  />
                </th>
                {selectedCols.map((colId) => {
                  const col = colMap.get(colId)
                  if (!col) return null
                  const isSorted = sortCol === colId
                  const w = campColWidths.getWidth(colId)
                  return (
                    <th
                      key={colId}
                      onClick={() => toggleSort(colId)}
                      style={campColWidths.getColStyle(colId)}
                      className={`relative overflow-hidden py-3 px-4 whitespace-nowrap cursor-pointer select-none transition-colors ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      } ${isSorted ? 'text-white' : 'hover:text-slate-200'}`}
                    >
                      <span
                        className={`inline-flex items-center gap-1 ${
                          col.align === 'right' ? 'justify-end' : col.align === 'center' ? 'justify-center' : ''
                        }`}
                      >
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
                        currentWidth={w}
                        onResize={campColWidths.setWidth}
                        onReset={campColWidths.resetWidth}
                        onFreeze={campColWidths.freezeWidths}
                      />
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/70 text-[13px]">
              {[...filtered]
                .sort((a, b) => {
                  if (sortCol === 'name') {
                    return sortDir === 'asc' ? a.name.localeCompare(b.name, 'ru') : b.name.localeCompare(a.name, 'ru')
                  }
                  if (sortCol === 'group' || sortCol === 'domain' || sortCol === 'source' || sortCol === 'status') {
                    const av = String((a as any)[sortCol] ?? '')
                    const bv = String((b as any)[sortCol] ?? '')
                    return sortDir === 'asc' ? av.localeCompare(bv, 'ru') : bv.localeCompare(av, 'ru')
                  }
                  if (sortCol === 'streams') {
                    return sortDir === 'asc'
                      ? a.streams.length - b.streams.length
                      : b.streams.length - a.streams.length
                  }
                  const av = getKeitaroStatNumeric(sortCol, a)
                  const bv = getKeitaroStatNumeric(sortCol, b)
                  return sortDir === 'asc' ? av - bv : bv - av
                })
                .map((c) => {
                const hasCloak = c.streams.some((s) => s.type === 'forced')
                return (
                  <tr
                    key={c.id}
                    onClick={() => onOpenCampaign(c.id)}
                    className="hover:bg-[#161C2C]/70 transition-colors cursor-pointer group"
                  >
                    <td className="sticky left-0 z-10 bg-[#111622] group-hover:bg-[#161C2C] border-r border-[#1E2638]/70 py-3.5 px-4 whitespace-nowrap transition-colors">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            c.status === 'active'
                              ? 'bg-[#10B981]'
                              : c.status === 'warning'
                                ? 'bg-[#F43F5E]'
                                : 'bg-slate-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-100 group-hover:text-[#60A5FA] flex items-center gap-1.5">
                            <TruncatedCell
                              text={c.name}
                              maxWidth={Math.max(80, (campColWidths.getWidth('name', 220) ?? 220) - 70)}
                            />
                            {hasCloak && (
                              <span
                                title="Настроен перехватывающий поток клоакинга"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#F59E0B]/12 text-[#F59E0B]"
                              >
                                <ShieldCheck className="w-3 h-3" />
                                Клоака
                              </span>
                            )}
                            <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 text-[#3B82F6] transition-opacity" />
                          </div>
                          <div className="text-[11.5px] text-slate-500 flex items-center gap-1.5">
                            <span>{c.domain}</span>
                            {c.groupName && c.groupName !== 'Общие' && (
                              <span className="px-1.5 py-0.2 rounded bg-[#1E2638] text-slate-400 text-[10.5px]">
                                {c.groupName}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    {selectedCols.map((colId) => {
                      const col = colMap.get(colId)
                      if (!col) return null
                      return (
                        <td
                          key={colId}
                          className={`py-3.5 px-4 whitespace-nowrap ${
                            col.align === 'right'
                              ? 'text-right'
                              : col.align === 'center'
                                ? 'text-center'
                                : 'text-left'
                          }`}
                        >
                          {renderCell(colId, c)}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ColumnsSelectorModal
        open={colsOpen}
        title="Выбор колонок — Кампании"
        allColumns={CAMPAIGN_COLUMNS}
        selectedIds={selectedCols}
        defaultIds={DEFAULT_CAMPAIGN_COLS}
        onClose={() => setColsOpen(false)}
        onApply={setSelectedCols}
      />

      <DialogShell
        open={costModalOpen}
        title="Обновить расходы (Update Costs)"
        onClose={() => setCostModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveCosts} className="space-y-3.5 text-[13px]">
          <div className="space-y-1">
            <label className="text-slate-400">Кампания</label>
            <CustomSelect
              value={costCampId}
              options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
              onChange={setCostCampId}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-slate-400">Сумма расхода</label>
              <NumberInput
                value={Number(costAmount) || 0}
                onChange={(val) => setCostAmount(String(val))}
                min={0}
                step={5}
                prefix="$"
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-400">Sub ID 1 (опц.)</label>
              <input
                value={costSub1}
                onChange={(e) => setCostSub1(e.target.value)}
                placeholder="Все клики"
                className="w-full h-10 sm:h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCostModalOpen(false)}
              className="h-10 sm:h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-300 cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="h-10 sm:h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white font-medium cursor-pointer"
            >
              Обновить расход
            </button>
          </div>
        </form>
      </DialogShell>
    </div>
  )
}
