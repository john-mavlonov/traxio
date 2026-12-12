import { useEffect, useState } from 'react'
import { Download, Play, Layers, ArrowUp, ArrowDown } from 'lucide-react'
import { CustomSelect, type SelectOption } from '../components/ui/CustomSelect'
import type { DateRange } from '../components/ui/DateRangePicker'
import { api } from '../api/client'

interface ReportRow {
  group: string
  clicks: number
  unique: number
  botsPercent: number
  lpCtr: number
  leads: number
  cr: number
  epc: number
  cost: number
  revenue: number
  profit: number
  roi: number
}

const GROUP_OPTIONS: SelectOption[] = [
  'Кампания',
  'Страна',
  'Поток',
  'Оффер',
  'Лендинг',
  'Устройство',
  'Модель телефона',
  'Провайдер / ISP',
  'Мобильный оператор',
  'Sub ID 1',
  'Sub ID 2',
  'Sub ID 3',
  'Sub ID 4',
  'Sub ID 5',
  'Keyword',
  'Браузер',
  'ОС',
].map((g) => ({ value: g, label: g }))

export function ReportsPage({ dateRange }: { dateRange: DateRange }) {
  const [g1, setG1] = useState('Кампания')
  const [g2, setG2] = useState('Страна')
  const [g3, setG3] = useState('Устройство')
  const [rows, setRows] = useState<ReportRow[]>([])
  const [queryMs, setQueryMs] = useState(0)
  const [loading, setLoading] = useState(false)
  const [sortCol, setSortCol] = useState<keyof ReportRow>('clicks')
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')

  const toggleSort = (col: keyof ReportRow) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortCol(col)
      setSortDir(col === 'group' ? 'asc' : 'desc')
    }
  }

  const sortedRows = [...rows].sort((a, b) => {
    if (sortCol === 'group') {
      return sortDir === 'asc' ? a.group.localeCompare(b.group, 'ru') : b.group.localeCompare(a.group, 'ru')
    }
    return sortDir === 'asc'
      ? Number(a[sortCol]) - Number(b[sortCol])
      : Number(b[sortCol]) - Number(a[sortCol])
  })

  const runReport = () => {
    setLoading(true)
    api
      .queryReport({ g1, g2, g3, from: dateRange.from, to: dateRange.to })
      .then((res) => {
        setRows(Array.isArray(res.rows) ? res.rows : [])
        setQueryMs(res.queryMs ?? 0)
      })
      .catch(() => setRows([]))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    runReport()
  }, [dateRange.from, dateRange.to])

  const exportCsv = () => {
    const header = ['Группа', 'Клики', 'Уники', 'Боты %', 'Лиды', 'CR', 'Расход', 'Доход', 'Профит', 'ROI']
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          `"${r.group.replace(/"/g, '""')}"`,
          r.clicks,
          r.unique,
          r.botsPercent.toFixed(1),
          r.leads,
          r.cr.toFixed(2),
          r.cost.toFixed(2),
          r.revenue.toFixed(2),
          r.profit.toFixed(2),
          r.roi.toFixed(1),
        ].join(','),
      ),
    ]
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `traxio-report-${dateRange.from}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <div className="bg-[#111622] border border-[#1E2638] rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          {[
            { label: 'Группировка 1', value: g1, setter: setG1 },
            { label: 'Группировка 2', value: g2, setter: setG2 },
            { label: 'Группировка 3', value: g3, setter: setG3 },
          ].map((g) => (
            <div key={g.label} className="space-y-1 w-full sm:w-44">
              <label className="flex items-center gap-1 text-[11.5px] text-slate-400">
                <Layers className="w-3 h-3 text-slate-500" />
                {g.label}
              </label>
              <CustomSelect value={g.value} options={GROUP_OPTIONS} onChange={g.setter} />
            </div>
          ))}

          <button
            onClick={runReport}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 h-9.5 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium leading-none transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="leading-none">{loading ? 'Загрузка...' : 'Построить'}</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[12px] font-mono text-slate-500">
            ClickHouse: <span className="text-[#10B981]">{queryMs} мс</span>
          </span>
          <button
            onClick={exportCsv}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#2C3752] disabled:opacity-40 text-[12.5px] text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                {(
                  [
                    { id: 'group', label: `${g1} → ${g2} → ${g3}`, align: 'left', px: 'px-4' },
                    { id: 'clicks', label: 'Клики', align: 'right', px: 'px-3' },
                    { id: 'unique', label: 'Уники', align: 'right', px: 'px-3' },
                    { id: 'botsPercent', label: 'Боты %', align: 'right', px: 'px-3' },
                    { id: 'leads', label: 'Лиды', align: 'right', px: 'px-3' },
                    { id: 'cr', label: 'CR', align: 'right', px: 'px-3' },
                    { id: 'cost', label: 'Расход', align: 'right', px: 'px-3' },
                    { id: 'revenue', label: 'Доход', align: 'right', px: 'px-3' },
                    { id: 'profit', label: 'Профит', align: 'right', px: 'px-3' },
                    { id: 'roi', label: 'ROI', align: 'right', px: 'px-4' },
                  ] as { id: keyof ReportRow; label: string; align: 'left' | 'right'; px: string }[]
                ).map((c) => {
                  const isSorted = sortCol === c.id
                  return (
                    <th
                      key={c.id}
                      onClick={() => toggleSort(c.id)}
                      className={`py-3 ${c.px} ${c.align === 'right' ? 'text-right' : 'text-left'} whitespace-nowrap cursor-pointer select-none transition-colors ${
                        isSorted ? 'text-white' : 'hover:text-slate-200'
                      }`}
                    >
                      <span className={`inline-flex items-center gap-1 ${c.align === 'right' ? 'justify-end' : ''}`}>
                        <span>{c.label}</span>
                        {isSorted &&
                          (sortDir === 'desc' ? (
                            <ArrowDown className="w-3 h-3 text-[#60A5FA]" />
                          ) : (
                            <ArrowUp className="w-3 h-3 text-[#60A5FA]" />
                          ))}
                      </span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/70 text-[12.5px] font-mono tabular-nums">
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center font-sans text-[13px] text-slate-500">
                    Нет данных за выбранный период
                  </td>
                </tr>
              ) : (
                sortedRows.map((r) => (
                  <tr key={r.group} className="hover:bg-[#161C2C]/70 transition-colors">
                    <td className="py-3 px-4 font-sans font-medium text-slate-200 whitespace-nowrap">
                      {r.group.replace(/__unknown__/g, 'Неизвестный')}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-200">{r.clicks.toLocaleString('ru-RU')}</td>
                    <td className="py-3 px-3 text-right text-slate-300">{r.unique.toLocaleString('ru-RU')}</td>
                    <td className="py-3 px-3 text-right text-[#F59E0B]">{r.botsPercent.toFixed(1)}%</td>
                    <td className="py-3 px-3 text-right text-slate-200">{r.leads}</td>
                    <td className="py-3 px-3 text-right text-slate-300">{r.cr.toFixed(2)}%</td>
                    <td className="py-3 px-3 text-right text-slate-400">${r.cost.toFixed(2)}</td>
                    <td className="py-3 px-3 text-right text-slate-200">${r.revenue.toFixed(2)}</td>
                    <td
                      className={`py-3 px-3 text-right font-semibold ${
                        r.profit >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'
                      }`}
                    >
                      {r.profit >= 0 ? '+' : '-'}${Math.abs(r.profit).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`inline-flex items-center justify-center min-w-[58px] px-2 py-0.5 rounded text-[11.5px] font-semibold ${
                          r.roi >= 0
                            ? 'bg-[#10B981]/12 text-[#10B981]'
                            : 'bg-[#F43F5E]/12 text-[#F43F5E]'
                        }`}
                      >
                        {r.roi >= 0 ? '+' : ''}
                        {r.roi.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
