import { useEffect, useState } from 'react'
import { ShieldAlert, RefreshCw, Save } from 'lucide-react'
import { api } from '../api/client'

export function BotDBPanel({
  onNotify,
}: {
  onNotify?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void
}) {
  const [torNodes, setTorNodes] = useState(0)
  const [crawlerPatterns, setCrawlerPatterns] = useState(0)
  const [customUAsCount, setCustomUAsCount] = useState(0)
  const [customIPsCount, setCustomIPsCount] = useState(0)
  const [updatedAt, setUpdatedAt] = useState('')
  const [customUAsRaw, setCustomUAsRaw] = useState('')
  const [customIPsRaw, setCustomIPsRaw] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = () => {
    api
      .getBotDBRules()
      .then((res) => {
        setTorNodes(res.torNodes ?? 0)
        setCrawlerPatterns(res.crawlerPatterns ?? 0)
        setCustomUAsCount(res.customUAs ?? 0)
        setCustomIPsCount(res.customIPs ?? 0)
        setUpdatedAt(res.updatedAt || '')
        setCustomUAsRaw(res.customUAsRaw || '')
        setCustomIPsRaw(res.customIPsRaw || '')
      })
      .catch(() => {})
  }

  useEffect(load, [])

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      const res = await api.refreshBotDB()
      setTorNodes(res.torNodes ?? 0)
      setCrawlerPatterns(res.crawlerPatterns ?? 0)
      onNotify?.(
        `Внешние базы обновлены: ${res.torNodes} Tor-узлов, ${res.crawlerPatterns} UA-сигнатур ботов`,
        'success',
      )
    } catch {
      onNotify?.('Не удалось обновить внешние базы ботов', 'error')
    } finally {
      setRefreshing(false)
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await api.saveBotDBRules({ customUAsRaw, customIPsRaw })
      setCustomUAsCount(res.customUAs ?? 0)
      setCustomIPsCount(res.customIPs ?? 0)
      onNotify?.(
        `Кастомная база ботов сохранена и применена (UA: ${res.customUAs}, IP/CIDR: ${res.customIPs})`,
        'success',
      )
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Ошибка сохранения базы ботов', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Summary & Auto-update header */}
      <div className="bg-[#111622] border border-[#1E2638] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[#F59E0B]" />
            <div>
              <h3 className="text-[15px] font-semibold text-white">База ботов и антифрод-сигнатуры</h3>
              <p className="text-[12px] text-slate-400">
                Внешние базы (Tor Exit Nodes + crawler-user-agents) обновляются автоматически раз в 24 часа
                {updatedAt && !updatedAt.startsWith('0001')
                  ? ` · Обновлено: ${new Date(updatedAt).toLocaleString('ru-RU')}`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[#0D121D] border border-[#2C3752] hover:border-[#3B82F6] text-[12.5px] font-medium leading-none text-slate-200 hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#60A5FA]' : ''}`} />
            <span>{refreshing ? 'Обновление...' : 'Обновить внешние базы'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Tor Exit Nodes', value: torNodes.toLocaleString('ru-RU'), color: 'text-[#F59E0B]' },
            { label: 'Автобаза UA (regex)', value: crawlerPatterns.toLocaleString('ru-RU'), color: 'text-[#60A5FA]' },
            { label: 'Свои UA-сигнатуры', value: customUAsCount.toLocaleString('ru-RU'), color: 'text-[#34D399]' },
            { label: 'Свои IP / CIDR', value: customIPsCount.toLocaleString('ru-RU'), color: 'text-[#A78BFA]' },
          ].map((s) => (
            <div key={s.label} className="p-3.5 rounded-xl bg-[#0D121D] border border-[#1E2638]">
              <div className="text-[11.5px] text-slate-400">{s.label}</div>
              <div className={`text-[20px] font-bold font-mono tabular-nums mt-1 ${s.color}`}>{s.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Custom UA & IP Editors */}
      <form onSubmit={handleSave} className="bg-[#111622] border border-[#1E2638] rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[13px]">
          <div className="space-y-1.5">
            <label className="text-slate-200 font-medium block">Свои сигнатуры User-Agent (по одной на строку)</label>
            <p className="text-[11.5px] text-slate-500">
              Поддерживаются подстроки (<code className="font-mono">CheckHost</code>), маски (<code className="font-mono">*MyScraper*</code>) и регулярки (<code className="font-mono">/bot|spider/i</code>).
            </p>
            <textarea
              rows={10}
              value={customUAsRaw}
              onChange={(e) => setCustomUAsRaw(e.target.value)}
              spellCheck={false}
              placeholder={'CheckHost\n*CustomScanner*\n/^MyBot\\/[0-9]+/i'}
              className="w-full p-3 rounded-xl bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12px] text-slate-200 placeholder-slate-600 focus:outline-none resize-y"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-200 font-medium block">Свои IP и подсети CIDR ботов (по одному на строку)</label>
            <p className="text-[11.5px] text-slate-500">
              Указывайте одиночные IP (<code className="font-mono">162.217.248.181</code>) или подсети (<code className="font-mono">162.217.248.0/24</code>). Применяется мгновенно без перезапуска.
            </p>
            <textarea
              rows={10}
              value={customIPsRaw}
              onChange={(e) => setCustomIPsRaw(e.target.value)}
              spellCheck={false}
              placeholder={'162.217.248.181\n185.220.101.0/24\n# Комментарий'}
              className="w-full p-3 rounded-xl bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12px] text-slate-200 placeholder-slate-600 focus:outline-none resize-y"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-[12px] text-slate-500">
            Совет: вы также можете добавлять IP или User-Agent в базу ботов в 1 клик прямо из карточки любого клика в логах.
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white text-[13px] font-medium leading-none cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Сохранение...' : 'Сохранить базу ботов'}</span>
          </button>
        </div>
      </form>
    </div>
  )
}
