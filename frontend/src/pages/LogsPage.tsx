import { useEffect, useState } from 'react'
import { ShieldCheck, ShieldAlert, Search, Radio, RefreshCw } from 'lucide-react'
import { api, getAuthToken } from '../api/client'
import type { ClickLogEntry } from '../types/traxio'
import { ClickDetailsModal } from '../components/ClickDetailsModal'
import { BrowserIcon, CountryBadge, DeviceIcon, OSIcon } from '../components/ui/MetaIcons'
import { useHashTab } from '../hooks/useHashTab'

const fmt = (v?: string) => (!v || v === '__unknown__' ? 'Неизвестный' : v)
const LOG_TABS = ['clicks', 'postbacks'] as const

export function LogsPage() {
  const [viewMode, setViewMode] = useHashTab<'clicks' | 'postbacks'>('tab', 'clicks', LOG_TABS)
  const [verdictFilter, setVerdictFilter] = useState<'all' | 'allowed' | 'blocked'>('all')
  const [search, setSearch] = useState('')
  const [logs, setLogs] = useState<ClickLogEntry[]>([])
  const [postbacks, setPostbacks] = useState<any[]>([])
  const [selected, setSelected] = useState<ClickLogEntry | null>(null)
  const [liveConnected, setLiveConnected] = useState(false)

  const loadLogs = () => {
    if (viewMode === 'postbacks') {
      api
        .listPostbacks()
        .then((list) => setPostbacks(Array.isArray(list) ? list : []))
        .catch(() => {})
      return
    }
    api
      .listLogs({ verdict: verdictFilter, search })
      .then((list) => setLogs(Array.isArray(list) ? list : []))
      .catch(() => {})
  }

  useEffect(() => {
    loadLogs()
  }, [viewMode, verdictFilter, search])

  useEffect(() => {
    const token = getAuthToken()
    if (!token) return
    const es = new EventSource(`/api/logs/stream?token=${encodeURIComponent(token)}`)
    es.onopen = () => setLiveConnected(true)
    es.onerror = () => setLiveConnected(false)
    es.onmessage = (evt) => {
      try {
        const entry = JSON.parse(evt.data) as ClickLogEntry
        setLogs((prev) => [entry, ...prev].slice(0, 200))
      } catch {
        // ignore ping
      }
    }
    return () => {
      es.close()
      setLiveConnected(false)
    }
  }, [])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Switch: Clicks Log vs Postback Log (#19) */}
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
              onClick={() => setViewMode('postbacks')}
              className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'postbacks' ? 'bg-[#3B82F6] text-white font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Лог постбэков
            </button>
          </div>

          {viewMode === 'clicks' && (
            <>
              <div className="relative w-full sm:w-60">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="IP, ISP, страна, кампания..."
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

        <div className="flex items-center gap-2">
          <button
            onClick={loadLogs}
            title="Обновить"
            className="h-8.5 w-8.5 flex items-center justify-center rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-slate-300 hover:text-white cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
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

      {viewMode === 'postbacks' ? (
        <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] font-medium text-slate-400 uppercase">
                  <th className="py-3 px-4">Время</th>
                  <th className="py-3 px-3">Направление</th>
                  <th className="py-3 px-3">SubID (Click ID)</th>
                  <th className="py-3 px-3">Статус</th>
                  <th className="py-3 px-3 text-right">Выплата</th>
                  <th className="py-3 px-3">HTTP</th>
                  <th className="py-3 px-4">URL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2638]/70 font-mono">
                {postbacks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center font-sans text-slate-500">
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
                      <td className="py-3 px-3 text-slate-200 whitespace-nowrap">{pb.clickId}</td>
                      <td className="py-3 px-3 text-[#10B981] whitespace-nowrap">{pb.status}</td>
                      <td className="py-3 px-3 text-right text-[#10B981] whitespace-nowrap">
                        ${Number(pb.payout ?? 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={pb.httpCode >= 200 && pb.httpCode < 300 ? 'text-[#10B981]' : 'text-[#FB7185]'}>
                          {pb.httpCode}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-400 truncate max-w-[320px]">{pb.url}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      /* Full-Width Logs Table (click any row to open wide detailed modal) */
      <div className="bg-[#111622] border border-[#1E2638] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2638] bg-[#0D111A]/60 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-4 whitespace-nowrap">Время</th>
                <th className="py-3 px-3 whitespace-nowrap">Вердикт</th>
                <th className="py-3 px-3 whitespace-nowrap">IP / Гео</th>
                <th className="py-3 px-3 whitespace-nowrap">ISP / Провайдер</th>
                <th className="py-3 px-3 whitespace-nowrap">Устройство / ОС</th>
                <th className="py-3 px-3 whitespace-nowrap">Кампания / Поток</th>
                <th className="py-3 px-3 whitespace-nowrap">Sub ID 1</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Доход</th>
                <th className="py-3 px-3 whitespace-nowrap">Куда ушёл</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Задержка</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2638]/70 text-[12.5px]">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-500">
                    Кликов пока нет — перейдите по трекинг-ссылке кампании
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const isAllowed = entry.verdict === 'allowed'
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setSelected(entry)}
                      className="hover:bg-[#161C2C]/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                        {entry.time}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {isAllowed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#10B981]/12 text-[#10B981] text-[11.5px] font-medium">
                            <ShieldCheck className="w-3 h-3" />
                            Пропущен
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F59E0B]/12 text-[#F59E0B] text-[11.5px] font-medium">
                            <ShieldAlert className="w-3 h-3" />
                            {entry.verdict === 'bot' ? 'Бот' : entry.verdict === 'proxy' ? 'Прокси' : 'Клоака'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-200 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <CountryBadge code={entry.country} />
                          <span>{entry.ip}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-400 whitespace-nowrap max-w-[180px] truncate">
                        {fmt(entry.isp)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <DeviceIcon value={entry.device} />
                          <OSIcon value={entry.os} />
                          <BrowserIcon value={entry.browser} />
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="text-slate-200 font-medium">{entry.campaign}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                          {entry.stream || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[12px] text-[#93C5FD] whitespace-nowrap max-w-[140px] truncate">
                        {entry.subId1 || '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {Number(entry.revenue ?? 0) > 0 ? (
                          <span className="text-[#34D399] font-semibold">
                            +${Number(entry.revenue).toFixed(2)}
                          </span>
                        ) : Number(entry.conversions ?? 0) > 0 ? (
                          <span className="text-[#60A5FA]">Лид</span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-400 truncate max-w-[200px]">
                        {entry.destination || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#10B981] tabular-nums whitespace-nowrap">
                        {Number(entry.latencyMs ?? 0).toFixed(2)} мс
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      <ClickDetailsModal click={selected} onClose={() => setSelected(null)} />
    </div>
  )
}
