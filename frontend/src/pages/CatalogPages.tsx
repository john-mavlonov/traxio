import { useEffect, useState } from 'react'
import { Plus, Upload, CheckCircle2, AlertTriangle, XCircle, Copy, Shield, Settings2, Check, Trash2, RefreshCw, Lock, Pencil, Eye, Monitor, Tablet, Smartphone } from 'lucide-react'
import { DialogShell } from '../components/ui/DialogShell'
import { QRCodeSVG } from 'qrcode.react'
import { CustomSelect, type SelectOption } from '../components/ui/CustomSelect'
import {
  ColumnsSelectorModal,
  useTableColumns,
  type ColumnDef,
} from '../components/ui/ColumnsSelectorModal'
import { ConfirmDeleteModal } from '../components/ui/ConfirmDeleteModal'
import {
  CreateDomainModal,
  CreateNetworkModal,
  CreateOfferModal,
  CreateSourceModal,
  UploadLandingModal,
} from '../components/CreateEntityModals'
import { api } from '../api/client'
import { KEITARO_STAT_COLUMNS, renderKeitaroStatCell } from '../utils/keitaroColumns'
import { UpdatesPanel } from '../components/UpdatesPanel'
import { BotDBPanel } from '../components/BotDBPanel'
import { useHashTab } from '../hooks/useHashTab'
import { setSystemTimeZone, type DateRange } from '../components/ui/DateRangePicker'
import { TruncatedCell, TableHeaderLabel } from '../components/ui/TruncatedCell'
import { ColumnResizeHandle, useColumnWidths } from '../hooks/useColumnWidths'

interface PageNotifyProps {
  onNotify?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void
  onDataChanged?: () => void
  dateRange?: DateRange
}

function fmtSize(bytes: number) {
  if (!bytes) return '—'
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`
}

/* ==================== LANDINGS ==================== */
const LANDING_COLUMNS: ColumnDef[] = [
  { id: 'type', label: 'Тип', align: 'left' },
  { id: 'group', label: 'Группа', align: 'left' },
  { id: 'url', label: 'URL', align: 'left' },
  { id: 'size', label: 'Размер', align: 'right' },
  { id: 'updated', label: 'Обновлён', align: 'right' },
  ...KEITARO_STAT_COLUMNS,
]
const DEFAULT_LANDING_COLS = ['type', 'group', 'size', 'clicks', 'lp_clicks', 'lp_ctr', 'updated']

export function LandingsPage({ onNotify, onDataChanged, dateRange }: PageNotifyProps) {
  const [items, setItems] = useState<any[]>([])
  const [colsOpen, setColsOpen] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<any | null>(null)
  const [deleting, setDeleting] = useState<any | null>(null)
  const [previewItem, setPreviewItem] = useState<any | null>(null)
  const [previewHtml, setPreviewHtml] = useState<string>('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop')
  const [selectedCols, setSelectedCols] = useTableColumns('traxio_cols_landings_v2', DEFAULT_LANDING_COLS)
  const lpColWidths = useColumnWidths('traxio_colw_landings', { name: 210, group: 130, url: 240 })

  const openPreview = async (l: any) => {
    setPreviewItem(l)
    setPreviewHtml('')
    setPreviewLoading(true)
    try {
      const html = await api.previewLandingHtml(l.id)
      setPreviewHtml(html)
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка загрузки предпросмотра', 'error')
      setPreviewItem(null)
    } finally {
      setPreviewLoading(false)
    }
  }
  const colMap = new Map(LANDING_COLUMNS.map((c) => [c.id, c]))

  const load = () => {
    api
      .listLandings(dateRange?.from, dateRange?.to)
      .then((list) => setItems(Array.isArray(list) ? list : []))
      .catch(() => {})
  }
  useEffect(load, [dateRange?.from, dateRange?.to])

  const handleSaveLanding = async (data: { name: string; group: string; type: string; url: string; file: File | null }) => {
    try {
      if (editing) {
        if (data.file) {
          const fd = new FormData()
          fd.append('name', data.name)
          fd.append('group', data.group)
          fd.append('type', data.type)
          fd.append('url', data.url)
          fd.append('file', data.file)
          await api.updateLanding(editing.id, fd)
        } else {
          await api.updateLanding(editing.id, {
            name: data.name,
            group: data.group,
            type: data.type,
            url: data.url,
          })
        }
        setEditing(null)
        load()
        onDataChanged?.()
        onNotify?.(`Лендинг «${data.name}» обновлён`, 'success')
      } else if (data.type === 'Внешний URL') {
        await api.createLandingUrl({
          name: data.name,
          group: data.group,
          type: data.type,
          url: data.url,
        })
        load()
        onDataChanged?.()
        onNotify?.(`Лендинг «${data.name}» добавлен`, 'success')
      } else {
        if (!data.file) return
        const fd = new FormData()
        fd.append('name', data.name)
        fd.append('group', data.group)
        fd.append('type', data.type)
        fd.append('file', data.file)
        await api.uploadLandingZip(fd)
        load()
        onDataChanged?.()
        onNotify?.(`Лендинг «${data.name}» загружен`, 'success')
      }
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка сохранения лендинга', 'error')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await api.deleteLanding(id)
      load()
      onDataChanged?.()
      onNotify?.('Лендинг удалён', 'warning')
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка удаления лендинга', 'error')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-slate-400">
          Локальные ZIP-лендинги и White Pages — отдаются без редиректа напрямую Go-движком
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setColsOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] leading-none text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Settings2 className="w-4 h-4 text-[#60A5FA]" />
            <span className="hidden sm:inline leading-none">Колонки</span>
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium leading-none cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span className="leading-none">Добавить лендинг</span>
          </button>
        </div>
      </div>

      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className={lpColWidths.getTableClass('text-left border-collapse text-[13px]')}>
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] text-slate-400 uppercase">
                <th
                  style={lpColWidths.getColStyle('name', 210)}
                  className="relative overflow-hidden py-3 px-5 whitespace-nowrap select-none"
                >
                  <TableHeaderLabel label="Название" />
                  <ColumnResizeHandle colId="name" currentWidth={lpColWidths.getWidth('name', 210)} onResize={lpColWidths.setWidth} onReset={lpColWidths.resetWidth} onFreeze={lpColWidths.freezeWidths} />
                </th>
                {selectedCols.map((id) => {
                  const col = colMap.get(id)
                  if (!col) return null
                  const w = lpColWidths.getWidth(id)
                  return (
                    <th
                      key={id}
                      style={lpColWidths.getColStyle(id)}
                      className={`relative overflow-hidden py-3 px-4 whitespace-nowrap select-none ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      <TableHeaderLabel label={col.label} />
                      <ColumnResizeHandle colId={id} currentWidth={w} onResize={lpColWidths.setWidth} onReset={lpColWidths.resetWidth} onFreeze={lpColWidths.freezeWidths} />
                    </th>
                  )
                })}
                <th className="py-3 px-4 text-right w-28"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/70">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={selectedCols.length + 2} className="py-10 text-center text-slate-500">
                    Лендинги ещё не загружены — нажмите «Загрузить ZIP»
                  </td>
                </tr>
              ) : (
                items.map((l) => (
                  <tr key={l.id} className="hover:bg-[#161C2C]/70">
                    <td className="py-3.5 px-5 font-medium text-white whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditing(l)}
                        className="hover:text-[#60A5FA] transition-colors cursor-pointer text-left block max-w-full"
                      >
                        <TruncatedCell text={l.name} maxWidth={lpColWidths.getWidth('name', 210)} />
                      </button>
                    </td>
                    {selectedCols.map((id) => {
                      const col = colMap.get(id)
                      if (!col) return null
                      let content: React.ReactNode = '—'
                      if (id === 'type') content = <span className="text-slate-300">{l.type}</span>
                      else if (id === 'group') content = <TruncatedCell text={l.group} maxWidth={lpColWidths.getWidth('group', 130)} className="text-slate-400" />
                      else if (id === 'url') content = <TruncatedCell text={l.url} maxWidth={lpColWidths.getWidth('url', 240)} mono className="text-[12px] text-slate-400" />
                      else if (id === 'size') content = <span className="font-mono text-slate-400">{fmtSize(l.sizeBytes)}</span>
                      else if (id === 'updated') content = <span className="text-slate-500 font-mono text-[12px]">{l.updatedAt ? String(l.updatedAt).slice(0, 10) : '—'}</span>
                      else content = renderKeitaroStatCell(id, l)
                      return (
                        <td key={id} className={`py-3.5 px-4 whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'}`}>
                          {content}
                        </td>
                      )
                    })}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {l.type !== 'Внешний URL' && (
                          <button
                            type="button"
                            onClick={() => openPreview(l)}
                            title="Предпросмотр преленда"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#10B981] hover:bg-[#10B981]/10 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditing(l)}
                          title="Редактировать"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#60A5FA] hover:bg-[#1E2638] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(l)}
                          title="Удалить"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <UploadLandingModal
        open={modalOpen || Boolean(editing)}
        initialData={editing}
        onClose={() => {
          setModalOpen(false)
          setEditing(null)
        }}
        onSubmit={handleSaveLanding}
      />
      <ConfirmDeleteModal
        open={Boolean(deleting)}
        title="Удалить лендинг?"
        description={`Лендинг «${deleting?.name ?? ''}» будет удалён. Потоки, использующие его, перестанут его отдавать.`}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && handleDelete(deleting.id)}
      />
      <ColumnsSelectorModal
        open={colsOpen}
        title="Выбор колонок — Лендинги"
        allColumns={LANDING_COLUMNS}
        selectedIds={selectedCols}
        defaultIds={DEFAULT_LANDING_COLS}
        onClose={() => setColsOpen(false)}
        onApply={setSelectedCols}
      />

      <DialogShell
        open={Boolean(previewItem)}
        title={`Предпросмотр: ${previewItem?.name ?? ''}`}
        headerIcon={<Eye className="w-4 h-4 text-[#10B981]" />}
        onClose={() => {
          setPreviewItem(null)
          setPreviewHtml('')
        }}
        maxWidthClass="max-w-5xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#1E2638]">
          <span className="text-[11.5px] text-slate-400">
            Безопасный режим · клики не записываются в статистику
          </span>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0D111A] border border-[#1E2638]">
            {[
              { id: 'desktop', label: 'ПК', icon: Monitor },
              { id: 'tablet', label: 'Планшет', icon: Tablet },
              { id: 'mobile', label: 'Мобильный', icon: Smartphone },
            ].map((d) => {
              const Icon = d.icon
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setPreviewDevice(d.id as any)}
                  className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                    previewDevice === d.id
                      ? 'bg-[#3B82F6] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline leading-none">{d.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="bg-[#090C12] p-3 rounded-xl border border-[#1E2638] flex justify-center overflow-auto" style={{ height: '66vh' }}>
          {previewLoading ? (
            <div className="flex items-center justify-center text-slate-400 text-[13px] gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-[#3B82F6]" />
              Загрузка преленда...
            </div>
          ) : (
            <iframe
              title="Предпросмотр преленда"
              srcDoc={previewHtml}
              sandbox="allow-scripts allow-forms allow-modals allow-same-origin"
              className="bg-white rounded-lg border border-[#2C3752] shadow-2xl transition-all duration-200 h-full"
              style={{
                width:
                  previewDevice === 'mobile'
                    ? '390px'
                    : previewDevice === 'tablet'
                      ? '768px'
                      : '100%',
              }}
            />
          )}
        </div>
      </DialogShell>
    </div>
  )
}

/* ==================== OFFERS ==================== */
const OFFER_COLUMNS: ColumnDef[] = [
  { id: 'network', label: 'Партнёрка', align: 'left' },
  { id: 'url', label: 'URL', align: 'left' },
  { id: 'country', label: 'Гео', align: 'left' },
  { id: 'payout', label: 'Выплата', align: 'right' },
  { id: 'cap', label: 'Кап (день)', align: 'right' },
  { id: 'status', label: 'Статус', align: 'left' },
  ...KEITARO_STAT_COLUMNS,
]
const DEFAULT_OFFER_COLS = ['network', 'country', 'payout', 'cap', 'clicks', 'conversions', 'revenue', 'url']

export function OffersPage({ onNotify, onDataChanged, dateRange }: PageNotifyProps) {
  const [items, setItems] = useState<any[]>([])
  const [networks, setNetworks] = useState<{ id: string; name: string }[]>([])
  const [colsOpen, setColsOpen] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<any | null>(null)
  const [deleting, setDeleting] = useState<any | null>(null)
  const [selectedCols, setSelectedCols] = useTableColumns('traxio_cols_offers_v2', DEFAULT_OFFER_COLS)
  const offerColWidths = useColumnWidths('traxio_colw_offers', { name: 210, network: 150, url: 240 })
  const colMap = new Map(OFFER_COLUMNS.map((c) => [c.id, c]))

  const load = () => {
    api
      .listOffers(dateRange?.from, dateRange?.to)
      .then((list) => setItems(Array.isArray(list) ? list : []))
      .catch(() => {})
    api.listNetworks().then((list) => setNetworks(Array.isArray(list) ? list : [])).catch(() => {})
  }
  useEffect(load, [dateRange?.from, dateRange?.to])

  const handleSaveOffer = async (data: {
    name: string
    networkId: string | null
    url: string
    country: string
    payout: number
    dailyCap: number
  }) => {
    try {
      if (editing) {
        await api.updateOffer(editing.id, data)
        setEditing(null)
        load()
        onDataChanged?.()
        onNotify?.(`Оффер «${data.name}» обновлён`, 'success')
      } else {
        await api.createOffer(data)
        load()
        onDataChanged?.()
        onNotify?.(`Оффер «${data.name}» добавлен`, 'success')
      }
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка сохранения оффера', 'error')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await api.deleteOffer(id)
      load()
      onDataChanged?.()
      onNotify?.('Оффер удалён', 'warning')
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка удаления оффера', 'error')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-slate-400">Офферы, выплаты и дневные капы</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setColsOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] leading-none text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Settings2 className="w-4 h-4 text-[#60A5FA]" />
            <span className="hidden sm:inline leading-none">Колонки</span>
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium leading-none cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="leading-none">Добавить оффер</span>
          </button>
        </div>
      </div>

      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className={offerColWidths.getTableClass('text-left border-collapse text-[13px]')}>
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] text-slate-400 uppercase">
                <th
                  style={offerColWidths.getColStyle('name', 210)}
                  className="relative overflow-hidden py-3 px-5 whitespace-nowrap select-none"
                >
                  <TableHeaderLabel label="Оффер" />
                  <ColumnResizeHandle colId="name" currentWidth={offerColWidths.getWidth('name', 210)} onResize={offerColWidths.setWidth} onReset={offerColWidths.resetWidth} onFreeze={offerColWidths.freezeWidths} />
                </th>
                {selectedCols.map((id) => {
                  const col = colMap.get(id)
                  if (!col) return null
                  const w = offerColWidths.getWidth(id)
                  return (
                    <th
                      key={id}
                      style={offerColWidths.getColStyle(id)}
                      className={`relative overflow-hidden py-3 px-4 whitespace-nowrap select-none ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      <TableHeaderLabel label={col.label} />
                      <ColumnResizeHandle colId={id} currentWidth={w} onResize={offerColWidths.setWidth} onReset={offerColWidths.resetWidth} onFreeze={offerColWidths.freezeWidths} />
                    </th>
                  )
                })}
                <th className="py-3 px-4 text-right w-24"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/70">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={selectedCols.length + 2} className="py-10 text-center text-slate-500">
                    Офферы не добавлены — нажмите «Добавить оффер»
                  </td>
                </tr>
              ) : (
                items.map((o) => (
                  <tr key={o.id} className="hover:bg-[#161C2C]/70">
                    <td className="py-3.5 px-5 font-medium text-white whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditing(o)}
                        className="hover:text-[#60A5FA] transition-colors cursor-pointer text-left block max-w-full"
                      >
                        <TruncatedCell text={o.name} maxWidth={offerColWidths.getWidth('name', 210)} />
                      </button>
                    </td>
                    {selectedCols.map((id) => {
                      const col = colMap.get(id)
                      if (!col) return null
                      let content: React.ReactNode = '—'
                      if (id === 'network') content = <TruncatedCell text={o.network} maxWidth={offerColWidths.getWidth('network', 150)} className="text-slate-300" />
                      else if (id === 'url') content = <TruncatedCell text={o.url} maxWidth={offerColWidths.getWidth('url', 240)} mono className="text-[12px] text-slate-400" />
                      else if (id === 'country') content = <span className="font-mono text-slate-300">{o.country || 'Все'}</span>
                      else if (id === 'payout') content = <span className="font-mono text-[#10B981]">${Number(o.payout ?? 0).toFixed(2)}</span>
                      else if (id === 'cap') content = <span className="font-mono text-slate-300">{o.dailyCap > 0 ? o.dailyCap : '∞'}</span>
                      else if (id === 'status') content = <span className="text-slate-300">{o.status === 'active' ? 'Активен' : o.status || 'Активен'}</span>
                      else content = renderKeitaroStatCell(id, o)
                      return (
                        <td key={id} className={`py-3.5 px-4 whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'}`}>
                          {content}
                        </td>
                      )
                    })}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditing(o)}
                          title="Редактировать"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#60A5FA] hover:bg-[#1E2638] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(o)}
                          title="Удалить"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CreateOfferModal
        open={modalOpen || Boolean(editing)}
        initialData={editing}
        networks={networks}
        onClose={() => {
          setModalOpen(false)
          setEditing(null)
        }}
        onSubmit={handleSaveOffer}
      />
      <ConfirmDeleteModal
        open={Boolean(deleting)}
        title="Удалить оффер?"
        description={`Оффер «${deleting?.name ?? ''}» будет удалён безвозвратно.`}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && handleDelete(deleting.id)}
      />
      <ColumnsSelectorModal
        open={colsOpen}
        title="Выбор колонок — Офферы"
        allColumns={OFFER_COLUMNS}
        selectedIds={selectedCols}
        defaultIds={DEFAULT_OFFER_COLS}
        onClose={() => setColsOpen(false)}
        onApply={setSelectedCols}
      />
    </div>
  )
}

/* ==================== DOMAINS ==================== */
export function DomainsPage({ onNotify, onDataChanged }: PageNotifyProps) {
  const [items, setItems] = useState<any[]>([])
  const [campaigns, setCampaigns] = useState<{ id: string; name: string; alias: string }[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [checkingId, setCheckingId] = useState<string | null>(null)
  const [issuingId, setIssuingId] = useState<string | null>(null)
  const domColWidths = useColumnWidths('traxio_colw_domains', {
    domain: 210,
    ssl: 220,
    defaultCamp: 240,
    campaigns: 100,
  })
  const [deleting, setDeleting] = useState<any | null>(null)

  const handleIssueSSL = async (id: string) => {
    setIssuingId(id)
    try {
      const res = await api.issueDomainSSL(id)
      load()
      onNotify?.(`${res.domain}: ${res.ssl}`, 'success')
    } catch (e) {
      load()
      onNotify?.(e instanceof Error ? e.message : 'Не удалось выдать SSL', 'error')
    } finally {
      setIssuingId(null)
    }
  }

  const load = () => {
    api.listDomains().then((list) => setItems(Array.isArray(list) ? list : [])).catch(() => {})
    api
      .listCampaigns()
      .then((list) =>
        setCampaigns(
          Array.isArray(list) ? list.map((c: any) => ({ id: c.id, name: c.name, alias: c.alias })) : [],
        ),
      )
      .catch(() => {})
  }
  useEffect(load, [])

  const handleSetDefaultCampaign = async (domainObj: any, nextCampaignId: string) => {
    try {
      await api.updateDomain(domainObj.id, nextCampaignId || null)
      setItems((prev) =>
        prev.map((x) => (x.id === domainObj.id ? { ...x, defaultCampaignId: nextCampaignId || undefined } : x)),
      )
      if (nextCampaignId) {
        const camp = campaigns.find((c) => c.id === nextCampaignId)
        onNotify?.(
          `${domainObj.domain}/ → теперь открывает кампанию «${camp?.name || nextCampaignId}»`,
          'success',
        )
      } else {
        onNotify?.(`${domainObj.domain}/ → возвращена заглушка LinkCut`, 'info')
      }
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Не удалось обновить кампанию по умолчанию', 'error')
    }
  }

  // Auto-poll every 2s while any domain is undergoing initial DNS/SSL verification
  const hasChecking = items.some((d) => d.status === 'checking')
  useEffect(() => {
    if (!hasChecking) return
    const timer = setInterval(load, 2000)
    return () => clearInterval(timer)
  }, [hasChecking])

  const handleCreate = async (domain: string): Promise<boolean> => {
    try {
      const res = await api.createDomain(domain)
      load()
      onDataChanged?.()
      if (res.status === 'checking') {
        onNotify?.(`Домен «${res.domain || domain}» добавлен — идёт проверка DNS и SSL...`, 'info')
      } else if (res.status === 'online') {
        onNotify?.(`Домен «${res.domain || domain}» припаркован (${res.ssl})`, 'success')
      } else if (res.status === 'error') {
        onNotify?.(`Домен «${res.domain || domain}» добавлен, но НЕ припаркован к этому серверу (${res.ssl})`, 'error')
      } else {
        onNotify?.(`Домен «${res.domain || domain}» добавлен — ${res.ssl}`, 'warning')
      }
      return true
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка добавления домена', 'error')
      return false
    }
  }

  const handleCheckDNS = async (id: string) => {
    setCheckingId(id)
    try {
      const res = await api.checkDomain(id)
      load()
      onNotify?.(
        `${res.domain}: ${res.ssl}`,
        res.status === 'online' ? 'success' : res.status === 'error' ? 'error' : 'warning',
      )
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка проверки DNS/SSL', 'error')
    } finally {
      setCheckingId(null)
    }
  }

  const handleDeleteConfirm = async (transferTo?: string) => {
    if (!deleting) return
    try {
      const res = await api.deleteDomain(deleting.id, transferTo)
      load()
      onDataChanged?.()
      onNotify?.(
        res.transferred > 0
          ? `Перенесено кампаний: ${res.transferred}. Домен удалён.`
          : `Домен «${deleting.domain}» удалён`,
        'warning',
      )
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка удаления домена', 'error')
    }
  }

  const otherDomains = deleting
    ? ['localhost', ...items.filter((x) => x.id !== deleting.id).map((x) => x.domain)].filter(
        (v, i, a) => v !== deleting.domain && a.indexOf(v) === i,
      )
    : []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-slate-400">
          Припаркованные домены с реальной DNS/SSL-проверкой (фоновый мониторинг каждые 10 мин)
        </p>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium leading-none cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="leading-none">Припарковать домен</span>
        </button>
      </div>

      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-visible">
        <div className="overflow-x-auto overflow-y-visible">
          <table className={domColWidths.getTableClass('text-left border-collapse text-[13px]')}>
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11.5px] text-slate-400 uppercase">
                <th className="relative overflow-hidden py-3 px-5 whitespace-nowrap select-none" style={domColWidths.getColStyle('domain', 210)}>
                  <TableHeaderLabel label="Домен" />
                  <ColumnResizeHandle colId="domain" currentWidth={domColWidths.getWidth('domain', 210)} onResize={domColWidths.setWidth} onReset={domColWidths.resetWidth} onFreeze={domColWidths.freezeWidths} />
                </th>
                <th className="relative overflow-hidden py-3 px-4 whitespace-nowrap select-none" style={domColWidths.getColStyle('ssl', 220)}>
                  <TableHeaderLabel label="DNS / SSL-статус" />
                  <ColumnResizeHandle colId="ssl" currentWidth={domColWidths.getWidth('ssl', 220)} onResize={domColWidths.setWidth} onReset={domColWidths.resetWidth} onFreeze={domColWidths.freezeWidths} />
                </th>
                <th className="relative overflow-hidden py-3 px-4 whitespace-nowrap select-none" style={domColWidths.getColStyle('defaultCamp', 240)}>
                  <TableHeaderLabel label="Кампания на корне (/)" />
                  <ColumnResizeHandle colId="defaultCamp" currentWidth={domColWidths.getWidth('defaultCamp', 240)} onResize={domColWidths.setWidth} onReset={domColWidths.resetWidth} onFreeze={domColWidths.freezeWidths} />
                </th>
                <th className="relative overflow-hidden py-3 px-4 text-right whitespace-nowrap select-none" style={domColWidths.getColStyle('campaigns', 100)}>
                  <TableHeaderLabel label="Кампаний" />
                  <ColumnResizeHandle colId="campaigns" currentWidth={domColWidths.getWidth('campaigns', 100)} onResize={domColWidths.setWidth} onReset={domColWidths.resetWidth} onFreeze={domColWidths.freezeWidths} />
                </th>
                <th className="py-3 px-4 text-right w-28">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/70">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Припаркованных доменов нет — нажмите «Припарковать домен»
                  </td>
                </tr>
              ) : (
                items.map((d) => {
                  const sslStr = String(d.ssl || '')
                  const hasActiveSSL = sslStr.startsWith('SSL Активен')
                  const isLocal = sslStr.startsWith('Локальный')
                  return (
                    <tr key={d.id} className="hover:bg-[#161C2C]/70">
                      <td className="py-3.5 px-5 font-medium text-white whitespace-nowrap">
                        <TruncatedCell text={d.domain} maxWidth={domColWidths.getWidth('domain', 210)} mono />
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {d.status === 'checking' ? (
                          <span className="inline-flex items-center gap-1.5 text-[#60A5FA]">
                            <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
                            <TruncatedCell text={d.ssl} maxWidth={Math.max(80, (domColWidths.getWidth('ssl', 220) ?? 220) - 24)} />
                          </span>
                        ) : d.status === 'online' ? (
                          <span className="inline-flex items-center gap-1.5 text-[#34D399]">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <TruncatedCell text={d.ssl} maxWidth={Math.max(80, (domColWidths.getWidth('ssl', 220) ?? 220) - 24)} />
                          </span>
                        ) : d.status === 'error' ? (
                          <span className="inline-flex items-center gap-1.5 text-[#FDA4AF]">
                            <XCircle className="w-4 h-4 shrink-0 text-[#FB7185]" />
                            <TruncatedCell text={d.ssl} maxWidth={Math.max(80, (domColWidths.getWidth('ssl', 220) ?? 220) - 24)} />
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[#FCD34D]">
                            <AlertTriangle className="w-4 h-4 shrink-0 text-[#F59E0B]" />
                            <TruncatedCell text={d.ssl} maxWidth={Math.max(80, (domColWidths.getWidth('ssl', 220) ?? 220) - 24)} />
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 min-w-[230px]">
                        <CustomSelect
                          value={d.defaultCampaignId || ''}
                          options={[
                            { value: '', label: 'LinkCut (заглушка)' },
                            ...campaigns.map((c) => ({ value: c.id, label: `${c.name} (/${c.alias})` })),
                          ]}
                          onChange={(val) => handleSetDefaultCampaign(d, val)}
                          searchable={campaigns.length > 5}
                        />
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-slate-300 whitespace-nowrap">{d.campaigns ?? 0}</td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!hasActiveSSL && !isLocal && d.status !== 'checking' && (
                            <button
                              type="button"
                              onClick={() => handleIssueSSL(d.id)}
                              disabled={issuingId === d.id}
                              title="Выдать и проверить SSL-сертификат"
                              className="inline-flex items-center justify-center h-7 px-2.5 rounded-md bg-[#3B82F6]/15 hover:bg-[#3B82F6]/25 border border-[#3B82F6]/35 text-[11.5px] font-medium leading-none text-[#60A5FA] cursor-pointer"
                            >
                              {issuingId === d.id ? '...' : 'Выдать SSL'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCheckDNS(d.id)}
                            title="Проверить DNS и SSL сейчас"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#60A5FA] hover:bg-[#1E2638] cursor-pointer"
                          >
                            <RefreshCw className={`w-4 h-4 ${checkingId === d.id ? 'animate-spin' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(d)}
                            title="Удалить домен"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      <CreateDomainModal open={modalOpen} onClose={() => setModalOpen(false)} onSubmit={handleCreate} />
      <ConfirmDeleteModal
        open={Boolean(deleting)}
        title={`Удалить домен ${deleting?.domain ?? ''}?`}
        description="Домен будет отвязан от Caddy Auto-SSL и удалён из системы."
        transferCount={deleting?.campaigns ?? 0}
        transferOptions={otherDomains}
        onClose={() => setDeleting(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  )
}

/* ==================== NETWORKS ==================== */
const NETWORK_COLUMNS: ColumnDef[] = [
  { id: 'postback', label: 'Postback URL', align: 'left' },
  { id: 'offerParams', label: 'Параметры оффера', align: 'left' },
  { id: 'offers', label: 'Офферов', align: 'right' },
  ...KEITARO_STAT_COLUMNS,
]
const DEFAULT_NETWORK_COLS = ['postback', 'offerParams', 'offers', 'conversions', 'revenue']

export function NetworksPage({ onNotify, dateRange }: PageNotifyProps) {
  const [items, setItems] = useState<any[]>([])
  const [colsOpen, setColsOpen] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<any | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<any | null>(null)
  const [selectedCols, setSelectedCols] = useTableColumns('traxio_cols_networks_v2', DEFAULT_NETWORK_COLS)
  const netColWidths = useColumnWidths('traxio_colw_networks', { name: 190, postback: 280, offerParams: 190 })
  const colMap = new Map(NETWORK_COLUMNS.map((c) => [c.id, c]))

  const load = () => {
    api
      .listNetworks(dateRange?.from, dateRange?.to)
      .then((list) => setItems(Array.isArray(list) ? list : []))
      .catch(() => {})
  }
  useEffect(load, [dateRange?.from, dateRange?.to])

  const handleSaveNetwork = async (data: { name: string; postback: string; offerParams: string }) => {
    try {
      if (editing) {
        await api.updateNetwork(editing.id, data)
        setEditing(null)
        load()
        onNotify?.(`Партнёрка «${data.name}» обновлена`, 'success')
      } else {
        await api.createNetwork(data)
        load()
        onNotify?.(`Партнёрка «${data.name}» добавлена`, 'success')
      }
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка сохранения партнёрки', 'error')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await api.deleteNetwork(id)
      load()
      onNotify?.('Партнёрка удалена', 'warning')
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка удаления партнёрки', 'error')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-slate-400">Партнёрские сети и шаблоны S2S Postback</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setColsOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] leading-none text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Settings2 className="w-4 h-4 text-[#60A5FA]" />
            <span className="hidden sm:inline leading-none">Колонки</span>
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium leading-none cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="leading-none">Добавить партнёрку</span>
          </button>
        </div>
      </div>

      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className={netColWidths.getTableClass('text-left border-collapse text-[13px]')}>
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] text-slate-400 uppercase">
                <th
                  style={netColWidths.getColStyle('name', 190)}
                  className="relative overflow-hidden py-3 px-5 whitespace-nowrap select-none"
                >
                  <TableHeaderLabel label="Партнёрка" />
                  <ColumnResizeHandle colId="name" currentWidth={netColWidths.getWidth('name', 190)} onResize={netColWidths.setWidth} onReset={netColWidths.resetWidth} onFreeze={netColWidths.freezeWidths} />
                </th>
                {selectedCols.map((id) => {
                  const col = colMap.get(id)
                  if (!col) return null
                  const w = netColWidths.getWidth(id)
                  return (
                    <th
                      key={id}
                      style={netColWidths.getColStyle(id)}
                      className={`relative overflow-hidden py-3 px-4 whitespace-nowrap select-none ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      <TableHeaderLabel label={col.label} />
                      <ColumnResizeHandle colId={id} currentWidth={w} onResize={netColWidths.setWidth} onReset={netColWidths.resetWidth} onFreeze={netColWidths.freezeWidths} />
                    </th>
                  )
                })}
                <th className="py-3 px-4 text-right w-24"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/70">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={selectedCols.length + 2} className="py-10 text-center text-slate-500">
                    Партнёрские сети не добавлены — нажмите «Добавить партнёрку»
                  </td>
                </tr>
              ) : (
                items.map((n) => (
                  <tr key={n.id} className="hover:bg-[#161C2C]/70">
                    <td className="py-3.5 px-5 font-medium text-white whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditing(n)}
                        className="hover:text-[#60A5FA] transition-colors cursor-pointer text-left block max-w-full"
                      >
                        <TruncatedCell text={n.name} maxWidth={netColWidths.getWidth('name', 190)} />
                      </button>
                    </td>
                    {selectedCols.map((id) => {
                      const col = colMap.get(id)
                      if (!col) return null
                      let content: React.ReactNode = '—'
                      if (id === 'postback') {
                        content = (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(n.postback)
                              setCopiedId(n.id)
                              setTimeout(() => setCopiedId(null), 1500)
                            }}
                            className="inline-flex items-center gap-1.5 font-mono text-[12px] text-slate-400 hover:text-slate-200 cursor-pointer"
                          >
                            <TruncatedCell text={n.postback} maxWidth={Math.max(80, (netColWidths.getWidth('postback', 280) ?? 280) - 24)} mono />
                            {copiedId === n.id ? (
                              <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )}
                          </button>
                        )
                      }
                      else if (id === 'offerParams') content = <TruncatedCell text={n.offerParams} maxWidth={netColWidths.getWidth('offerParams', 190)} mono className="text-[12px] text-slate-400" />
                      else if (id === 'offers') content = <span className="font-mono text-slate-300">{n.offers ?? 0}</span>
                      else content = renderKeitaroStatCell(id, n)
                      return (
                        <td key={id} className={`py-3.5 px-4 whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'}`}>
                          {content}
                        </td>
                      )
                    })}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditing(n)}
                          title="Редактировать"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#60A5FA] hover:bg-[#1E2638] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(n)}
                          title="Удалить"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CreateNetworkModal
        open={modalOpen || Boolean(editing)}
        initialData={editing}
        onClose={() => {
          setModalOpen(false)
          setEditing(null)
        }}
        onSubmit={handleSaveNetwork}
      />
      <ConfirmDeleteModal
        open={Boolean(deleting)}
        title="Удалить партнёрку?"
        description={`Партнёрская сеть «${deleting?.name ?? ''}» будет удалена.`}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && handleDelete(deleting.id)}
      />
      <ColumnsSelectorModal
        open={colsOpen}
        title="Выбор колонок — Партнёрки"
        allColumns={NETWORK_COLUMNS}
        selectedIds={selectedCols}
        defaultIds={DEFAULT_NETWORK_COLS}
        onClose={() => setColsOpen(false)}
        onApply={setSelectedCols}
      />
    </div>
  )
}

/* ==================== SOURCES ==================== */
const SOURCE_COLUMNS: ColumnDef[] = [
  { id: 's2s', label: 'Исходящий S2S Postback', align: 'left' },
  { id: 'params', label: 'Параметры трекинга', align: 'left' },
  { id: 'campaigns', label: 'Кампаний', align: 'right' },
  ...KEITARO_STAT_COLUMNS,
]
const DEFAULT_SOURCE_COLS = ['s2s', 'params', 'campaigns', 'clicks', 'cost', 'revenue', 'roi']

export function SourcesPage({ onNotify, onDataChanged, dateRange }: PageNotifyProps) {
  const [items, setItems] = useState<any[]>([])
  const [colsOpen, setColsOpen] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<any | null>(null)
  const [deleting, setDeleting] = useState<any | null>(null)
  const [selectedCols, setSelectedCols] = useTableColumns('traxio_cols_sources_v2', DEFAULT_SOURCE_COLS)
  const srcColWidths = useColumnWidths('traxio_colw_sources', { name: 190, s2s: 260, params: 200 })
  const colMap = new Map(SOURCE_COLUMNS.map((c) => [c.id, c]))

  const load = () => {
    api
      .listSources(dateRange?.from, dateRange?.to)
      .then((list) => setItems(Array.isArray(list) ? list : []))
      .catch(() => {})
  }
  useEffect(load, [dateRange?.from, dateRange?.to])

  const handleSaveSource = async (data: { name: string; s2s: string; params: string }) => {
    try {
      if (editing) {
        await api.updateSource(editing.id, data)
        setEditing(null)
        load()
        onDataChanged?.()
        onNotify?.(`Источник «${data.name}» обновлён`, 'success')
      } else {
        await api.createSource(data)
        load()
        onDataChanged?.()
        onNotify?.(`Источник «${data.name}» добавлен`, 'success')
      }
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка сохранения источника', 'error')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await api.deleteSource(id)
      load()
      onDataChanged?.()
      onNotify?.('Источник удалён', 'warning')
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка удаления источника', 'error')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-slate-400">Источники трафика, параметры и исходящие S2S / CAPI</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setColsOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6]/60 text-[12.5px] leading-none text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Settings2 className="w-4 h-4 text-[#60A5FA]" />
            <span className="hidden sm:inline leading-none">Колонки</span>
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium leading-none cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="leading-none">Добавить источник</span>
          </button>
        </div>
      </div>

      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className={srcColWidths.getTableClass('text-left border-collapse text-[13px]')}>
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] text-slate-400 uppercase">
                <th
                  style={srcColWidths.getColStyle('name', 190)}
                  className="relative overflow-hidden py-3 px-5 whitespace-nowrap select-none"
                >
                  <TableHeaderLabel label="Источник" />
                  <ColumnResizeHandle colId="name" currentWidth={srcColWidths.getWidth('name', 190)} onResize={srcColWidths.setWidth} onReset={srcColWidths.resetWidth} onFreeze={srcColWidths.freezeWidths} />
                </th>
                {selectedCols.map((id) => {
                  const col = colMap.get(id)
                  if (!col) return null
                  const w = srcColWidths.getWidth(id)
                  return (
                    <th
                      key={id}
                      style={srcColWidths.getColStyle(id)}
                      className={`relative overflow-hidden py-3 px-4 whitespace-nowrap select-none ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      <TableHeaderLabel label={col.label} />
                      <ColumnResizeHandle colId={id} currentWidth={w} onResize={srcColWidths.setWidth} onReset={srcColWidths.resetWidth} onFreeze={srcColWidths.freezeWidths} />
                    </th>
                  )
                })}
                <th className="py-3 px-4 text-right w-24"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/70">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={selectedCols.length + 2} className="py-10 text-center text-slate-500">
                    Источники не добавлены — нажмите «Добавить источник»
                  </td>
                </tr>
              ) : (
                items.map((s) => (
                  <tr key={s.id} className="hover:bg-[#161C2C]/70">
                    <td className="py-3.5 px-5 font-medium text-white whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditing(s)}
                        className="hover:text-[#60A5FA] transition-colors cursor-pointer text-left block max-w-full"
                      >
                        <TruncatedCell text={s.name} maxWidth={srcColWidths.getWidth('name', 190)} />
                      </button>
                    </td>
                    {selectedCols.map((id) => {
                      const col = colMap.get(id)
                      if (!col) return null
                      let content: React.ReactNode = '—'
                      if (id === 's2s') content = <TruncatedCell text={s.s2s} maxWidth={srcColWidths.getWidth('s2s', 260)} mono className="text-[12px] text-[#60A5FA]" />
                      else if (id === 'params') content = <TruncatedCell text={s.params} maxWidth={srcColWidths.getWidth('params', 200)} mono className="text-[12px] text-slate-400" />
                      else if (id === 'campaigns') content = <span className="font-mono text-slate-200">{s.campaigns ?? 0}</span>
                      else content = renderKeitaroStatCell(id, s)
                      return (
                        <td key={id} className={`py-3.5 px-4 whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'}`}>
                          {content}
                        </td>
                      )
                    })}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditing(s)}
                          title="Редактировать"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#60A5FA] hover:bg-[#1E2638] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(s)}
                          title="Удалить"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#F43F5E] hover:bg-[#F43F5E]/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CreateSourceModal
        open={modalOpen || Boolean(editing)}
        initialData={editing}
        onClose={() => {
          setModalOpen(false)
          setEditing(null)
        }}
        onSubmit={handleSaveSource}
      />
      <ConfirmDeleteModal
        open={Boolean(deleting)}
        title="Удалить источник трафика?"
        description={`Источник «${deleting?.name ?? ''}» будет удалён.`}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && handleDelete(deleting.id)}
      />
      <ColumnsSelectorModal
        open={colsOpen}
        title="Выбор колонок — Источники"
        allColumns={SOURCE_COLUMNS}
        selectedIds={selectedCols}
        defaultIds={DEFAULT_SOURCE_COLS}
        onClose={() => setColsOpen(false)}
        onApply={setSelectedCols}
      />
    </div>
  )
}

/* ==================== SETTINGS ==================== */
const TIMEZONE_OPTIONS: SelectOption[] = [
  { value: 'UTC+3', label: 'UTC+3 (Москва)' },
  { value: 'UTC+0', label: 'UTC+0 (GMT / Лондон)' },
  { value: 'UTC+2', label: 'UTC+2 (Киев / Восточная Европа)' },
  { value: 'UTC+5', label: 'UTC+5 (Астана / Ташкент)' },
  { value: 'UTC+7', label: 'UTC+7 (Новосибирск / Бангкок)' },
  { value: 'UTC-5', label: 'UTC-5 (Нью-Йорк / EST)' },
]

const TTL_OPTIONS: SelectOption[] = [
  { value: '30', label: '30 дней' },
  { value: '90', label: '90 дней' },
  { value: '180', label: '180 дней' },
  { value: '365', label: '365 дней' },
]

const SETTINGS_TABS = ['general', 'botdb', 'updates'] as const

export function SettingsPage({ onNotify }: PageNotifyProps) {
  const [tab, setTab] = useHashTab<'general' | 'botdb' | 'updates'>('tab', 'general', SETTINGS_TABS)
  const [hasUpdateBadge, setHasUpdateBadge] = useState(false)
  const [timezone, setTimezone] = useState('UTC+3')
  const [ttl, setTtl] = useState('90')
  const [ipWhitelist, setIpWhitelist] = useState('')
  const [adminPath, setAdminPath] = useState('/admin')
  const [torCount, setTorCount] = useState(0)
  const [refreshingBot, setRefreshingBot] = useState(false)
  const [deviceModelsCount, setDeviceModelsCount] = useState(0)
  const [refreshingDevices, setRefreshingDevices] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newLogin, setNewLogin] = useState('admin')
  const [newPassword, setNewPassword] = useState('')
  const [savingCreds, setSavingCreds] = useState(false)

  const [twoFAEnabled, setTwoFAEnabled] = useState(false)
  const [twoFASecret, setTwoFASecret] = useState('')
  const [twoFAUrl, setTwoFAUrl] = useState('')
  const [twoFACode, setTwoFACode] = useState('')
  const [auditLogs, setAuditLogs] = useState<any[]>([])
  const auditColWidths = useColumnWidths('traxio_colw_audit', {
    time: 135,
    action: 150,
    entity: 160,
    details: 280,
    ip: 140,
  })

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        if (s.timezone) setTimezone(s.timezone)
        if (s.clickhouse_ttl_days) setTtl(s.clickhouse_ttl_days)
        if (s.admin_ip_whitelist !== undefined) setIpWhitelist(s.admin_ip_whitelist)
        if (s.admin_path) setAdminPath(s.admin_path)
      })
      .catch(() => {})
    api.getBotDBStatus().then((r) => setTorCount(r.torNodes ?? 0)).catch(() => {})
    api.getDeviceDBStatus().then((r) => setDeviceModelsCount(r.count ?? 0)).catch(() => {})
    api.get2FAStatus().then((r) => setTwoFAEnabled(Boolean(r.enabled))).catch(() => {})
    api.listAuditLogs().then((list) => setAuditLogs(Array.isArray(list) ? list : [])).catch(() => {})
  }, [])

  const saveSystem = async (nextTz: string, nextTtl: string, nextWl: string, nextAdminPath: string) => {
    const cleanPath = nextAdminPath.trim().startsWith('/') ? nextAdminPath.trim() : '/' + nextAdminPath.trim()
    setTimezone(nextTz)
    setTtl(nextTtl)
    setIpWhitelist(nextWl)
    setAdminPath(cleanPath)
    try {
      await api.saveSettings({
        timezone: nextTz,
        clickhouse_ttl_days: nextTtl,
        admin_ip_whitelist: nextWl.trim(),
        admin_path: cleanPath,
      })
      setSystemTimeZone(nextTz)
      onNotify?.('Системные настройки сохранены', 'success')
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка сохранения', 'error')
    }
  }

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingCreds(true)
    try {
      await api.updateCredentials({ currentPassword, newLogin, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      onNotify?.(`Логин и пароль обновлены (новый логин: ${newLogin})`, 'success')
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Ошибка обновления пароля', 'error')
    } finally {
      setSavingCreds(false)
    }
  }

  const handleRefreshBotDB = async () => {
    setRefreshingBot(true)
    try {
      const r = await api.refreshBotDB()
      setTorCount(r.torNodes ?? 0)
      onNotify?.(`BotDB обновлена: ${r.torNodes} Tor-узлов в памяти`, 'success')
    } catch {
      onNotify?.('Не удалось обновить BotDB', 'error')
    } finally {
      setRefreshingBot(false)
    }
  }

  const handleRefreshDeviceDB = async () => {
    setRefreshingDevices(true)
    try {
      const r = await api.refreshDeviceDB()
      setDeviceModelsCount(r.count ?? 0)
      onNotify?.(`База моделей обновлена: ${Number(r.count ?? 0).toLocaleString('ru-RU')} Android-моделей в RAM`, 'success')
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Не удалось обновить базу моделей', 'error')
    } finally {
      setRefreshingDevices(false)
    }
  }

  const handleStart2FA = async () => {
    try {
      const res = await api.setup2FA()
      setTwoFASecret(res.secret)
      setTwoFAUrl(res.otpauthUrl || '')
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка генерации 2FA', 'error')
    }
  }

  const handleEnable2FA = async () => {
    try {
      await api.enable2FA(twoFACode)
      setTwoFAEnabled(true)
      setTwoFASecret('')
      setTwoFAUrl('')
      setTwoFACode('')
      onNotify?.('2FA (Google Authenticator) успешно включена', 'success')
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Неверный код 2FA', 'error')
    }
  }

  const handleDisable2FA = async () => {
    await api.disable2FA().catch(() => {})
    setTwoFAEnabled(false)
    onNotify?.('2FA отключена', 'warning')
  }

  useEffect(() => {
    api
      .getUpdateStatus()
      .then((res) => setHasUpdateBadge(Boolean(res?.updateAvailable)))
      .catch(() => {})
  }, [])

  return (
    <div className="max-w-4xl space-y-5">
      <div className="inline-flex items-center p-1 rounded-xl bg-[#111622] border border-[#1E2638] gap-1">
        <button
          type="button"
          onClick={() => setTab('general')}
          className={`h-8.5 px-4 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
            tab === 'general' ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Основные и безопасность
        </button>
        <button
          type="button"
          onClick={() => setTab('botdb')}
          className={`h-8.5 px-4 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
            tab === 'botdb' ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          База ботов
        </button>
        <button
          type="button"
          onClick={() => setTab('updates')}
          className={`inline-flex items-center gap-2 h-8.5 px-4 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
            tab === 'updates' ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          <span>Обновления</span>
          {hasUpdateBadge && <span className="w-2 h-2 rounded-full bg-[#10B981]" />}
        </button>
      </div>

      {tab === 'updates' ? (
        <UpdatesPanel onNotify={onNotify} />
      ) : tab === 'botdb' ? (
        <BotDBPanel onNotify={onNotify} />
      ) : (
        <>
          <div className="bg-[#111622] border border-[#1E2638] rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2 text-white font-semibold text-[15px]">
          <Shield className="w-4 h-4 text-[#3B82F6]" />
          <span>Системные параметры TRAXIO</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
          <div className="space-y-1.5">
            <label className="text-[12.5px] text-slate-400 block">Часовой пояс отчётов</label>
            <CustomSelect
              value={timezone}
              options={TIMEZONE_OPTIONS}
              onChange={(v) => saveSystem(v, ttl, ipWhitelist, adminPath)}
              searchable
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12.5px] text-slate-400 block">База GeoIP</label>
            <div className="h-9.5 px-3 flex items-center justify-between rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-200">
              <span className="truncate">GeoLite2 City + ASN (RAM)</span>
              <span className="text-[11.5px] text-[#10B981] shrink-0 ml-2">Загружена</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[12.5px] text-slate-400 block">База ботов и Tor Exit Nodes</label>
            <div className="h-9.5 px-3 flex items-center justify-between rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-200">
              <span className="truncate font-mono text-[12px]">Tor: {torCount} узлов · BotDB OK</span>
              <button
                type="button"
                onClick={handleRefreshBotDB}
                disabled={refreshingBot}
                className="text-[11.5px] text-[#60A5FA] hover:text-white cursor-pointer ml-2 shrink-0"
              >
                {refreshingBot ? 'Обновление...' : 'Обновить'}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[12.5px] text-slate-400 block">База моделей устройств (Google Play)</label>
            <div className="h-9.5 px-3 flex items-center justify-between rounded-lg bg-[#0D121D] border border-[#1E2638] text-slate-200">
              <span className="truncate font-mono text-[12px]">
                {deviceModelsCount > 0
                  ? `Моделей: ${deviceModelsCount.toLocaleString('ru-RU')} · OK`
                  : 'Загрузка базы...'}
              </span>
              <button
                type="button"
                onClick={handleRefreshDeviceDB}
                disabled={refreshingDevices}
                className="text-[11.5px] text-[#60A5FA] hover:text-white cursor-pointer ml-2 shrink-0"
              >
                {refreshingDevices ? 'Обновление...' : 'Обновить'}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[12.5px] text-slate-400 block">Хранение логов (ClickHouse TTL)</label>
            <CustomSelect value={ttl} options={TTL_OPTIONS} onChange={(v) => saveSystem(timezone, v, ipWhitelist, adminPath)} />
          </div>
        </div>
      </div>

      {/* Security, Secret Admin Path (#28) & 2FA (#27) */}
      <div className="bg-[#111622] border border-[#1E2638] rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2 text-white font-semibold text-[15px]">
          <Lock className="w-4 h-4 text-[#F59E0B]" />
          <span>Безопасность, секретный вход и 2FA</span>
        </div>

        {/* Secret Admin Path */}
        <div className="space-y-2 text-[13px] pb-4 border-b border-[#1E2638]">
          <label className="text-slate-300 font-medium block">
            Секретный URL админки (на корневом «/» открывается публичный сервис коротких ссылок LinkCut)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={adminPath}
              onChange={(e) => setAdminPath(e.target.value)}
              spellCheck={false}
              placeholder="/admin"
              className="flex-1 h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => saveSystem(timezone, ttl, ipWhitelist, adminPath)}
              className="inline-flex items-center justify-center h-9.5 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[12.5px] font-medium leading-none cursor-pointer"
            >
              Сохранить путь
            </button>
          </div>
          <p className="text-[11.5px] text-slate-500">
            После смены пути открывайте админку по адресу{' '}
            <span className="font-mono text-[#93C5FD]">
              {window.location.origin}
              {adminPath.startsWith('/') ? adminPath : '/' + adminPath}
            </span>
          </p>
        </div>

        {/* Change Login & Password */}
        <form onSubmit={handleCredentialsSubmit} className="space-y-4 text-[13px] pb-4 border-b border-[#1E2638]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-slate-400">Текущий пароль</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-slate-400">Новый логин</label>
              <input
                required
                value={newLogin}
                onChange={(e) => setNewLogin(e.target.value)}
                className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-slate-400">Новый пароль (мин. 6)</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Новый пароль"
                className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11.5px] text-slate-500">
              Брутфорс-защита: блокировка IP после 5 неверных попыток на 5 мин.
            </span>
            <button
              type="submit"
              disabled={savingCreds}
              className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-45 text-white text-[12.5px] font-medium leading-none cursor-pointer"
            >
              {savingCreds ? 'Сохранение...' : 'Сменить логин и пароль'}
            </button>
          </div>
        </form>

        {/* 2FA TOTP (#27) */}
        <div className="space-y-3 pb-4 border-b border-[#1E2638] text-[13px]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-white font-medium">Двухфакторная аутентификация (2FA TOTP)</div>
              <div className="text-[11.5px] text-slate-500">
                Google Authenticator / Authy / 1Password — защита входа одноразовым 6-значным кодом
              </div>
            </div>
            {twoFAEnabled ? (
              <button
                type="button"
                onClick={handleDisable2FA}
                className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#1A1219] border border-[#9F1239]/55 text-[#F1D5DC] text-[12.5px] font-medium leading-none cursor-pointer"
              >
                Отключить 2FA
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStart2FA}
                className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#0D121D] border border-[#2C3752] hover:border-[#3B82F6] text-slate-200 text-[12.5px] font-medium leading-none cursor-pointer"
              >
                Настроить 2FA
              </button>
            )}
          </div>

          {twoFASecret && !twoFAEnabled && (
            <div className="p-4 rounded-xl bg-[#0D121D] border border-[#2C3752] flex flex-col sm:flex-row gap-4 items-start sm:items-center">
              {twoFAUrl && (
                <div className="p-2.5 rounded-xl bg-white shrink-0">
                  <QRCodeSVG value={twoFAUrl} size={148} level="M" />
                </div>
              )}
              <div className="flex-1 space-y-3 min-w-0">
                <div className="text-[12.5px] text-slate-300">
                  Отсканируйте QR-код в Google Authenticator или введите секретный ключ вручную:
                </div>
                <div className="p-2.5 rounded-lg bg-[#0A0D14] border border-[#1E2638] font-mono text-[13.5px] text-[#93C5FD] tracking-wider select-all break-all">
                  {twoFASecret}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    maxLength={6}
                    value={twoFACode}
                    onChange={(e) => setTwoFACode(e.target.value.replace(/\D/g, ''))}
                    placeholder="6-значный код"
                    className="w-44 h-9 px-3 rounded-lg bg-[#111622] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleEnable2FA}
                    className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-[12.5px] font-semibold leading-none cursor-pointer"
                  >
                    Подтвердить и включить
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* IP Whitelist */}
        <div className="space-y-2 text-[13px]">
          <label className="text-slate-400 block">
            IP Whitelist для доступа в админку (через запятую; пусто = доступ с любых IP)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={ipWhitelist}
              onChange={(e) => setIpWhitelist(e.target.value)}
              spellCheck={false}
              placeholder="Например: 203.0.113.10, 198.51.100.42"
              className="flex-1 h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-white placeholder-slate-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => saveSystem(timezone, ttl, ipWhitelist, adminPath)}
              className="inline-flex items-center justify-center h-9.5 px-4 rounded-lg bg-[#0D121D] border border-[#2C3752] hover:border-[#3B82F6] text-slate-200 hover:text-white text-[12.5px] font-medium leading-none cursor-pointer"
            >
              Сохранить Whitelist
            </button>
          </div>
        </div>
      </div>

      {/* Audit Log (#27) */}
      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1E2638]">
          <h3 className="text-[14px] font-semibold text-white">Журнал аудита действий</h3>
        </div>
        <div className="overflow-x-auto">
          <table className={auditColWidths.getTableClass('text-left border-collapse text-[12.5px]')}>
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] text-slate-400 uppercase">
                <th className="relative overflow-hidden py-2.5 px-4 whitespace-nowrap select-none" style={auditColWidths.getColStyle('time', 135)}>
                  <TableHeaderLabel label="Время" />
                  <ColumnResizeHandle colId="time" currentWidth={auditColWidths.getWidth('time', 135)} onResize={auditColWidths.setWidth} onReset={auditColWidths.resetWidth} onFreeze={auditColWidths.freezeWidths} />
                </th>
                <th className="relative overflow-hidden py-2.5 px-3 whitespace-nowrap select-none" style={auditColWidths.getColStyle('action', 150)}>
                  <TableHeaderLabel label="Действие" />
                  <ColumnResizeHandle colId="action" currentWidth={auditColWidths.getWidth('action', 150)} onResize={auditColWidths.setWidth} onReset={auditColWidths.resetWidth} onFreeze={auditColWidths.freezeWidths} />
                </th>
                <th className="relative overflow-hidden py-2.5 px-3 whitespace-nowrap select-none" style={auditColWidths.getColStyle('entity', 160)}>
                  <TableHeaderLabel label="Объект" />
                  <ColumnResizeHandle colId="entity" currentWidth={auditColWidths.getWidth('entity', 160)} onResize={auditColWidths.setWidth} onReset={auditColWidths.resetWidth} onFreeze={auditColWidths.freezeWidths} />
                </th>
                <th className="relative overflow-hidden py-2.5 px-3 whitespace-nowrap select-none" style={auditColWidths.getColStyle('details', 280)}>
                  <TableHeaderLabel label="Детали" />
                  <ColumnResizeHandle colId="details" currentWidth={auditColWidths.getWidth('details', 280)} onResize={auditColWidths.setWidth} onReset={auditColWidths.resetWidth} onFreeze={auditColWidths.freezeWidths} />
                </th>
                <th className="relative overflow-hidden py-2.5 px-4 text-right whitespace-nowrap select-none" style={auditColWidths.getColStyle('ip', 140)}>
                  <TableHeaderLabel label="IP" />
                  <ColumnResizeHandle colId="ip" currentWidth={auditColWidths.getWidth('ip', 140)} onResize={auditColWidths.setWidth} onReset={auditColWidths.resetWidth} onFreeze={auditColWidths.freezeWidths} />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/60">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    Записей пока нет
                  </td>
                </tr>
              ) : (
                auditLogs.slice(0, 20).map((a) => (
                  <tr key={a.id} className="hover:bg-[#161C2C]/60">
                    <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">{a.time}</td>
                    <td className="py-2.5 px-3 text-[#60A5FA] whitespace-nowrap">
                      <TruncatedCell text={a.action} maxWidth={auditColWidths.getWidth('action', 150)} mono />
                    </td>
                    <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                      <TruncatedCell text={a.entity} maxWidth={auditColWidths.getWidth('entity', 160)} />
                    </td>
                    <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                      <TruncatedCell text={a.details} maxWidth={auditColWidths.getWidth('details', 280)} />
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-500 whitespace-nowrap">
                      <TruncatedCell text={a.ip} maxWidth={auditColWidths.getWidth('ip', 140)} mono />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  )
}
