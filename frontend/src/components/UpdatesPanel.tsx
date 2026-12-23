import { useEffect, useState } from 'react'
import {
  RefreshCw,
  ExternalLink,
  Tag,
  Calendar,
  Download,
  RotateCcw,
  CheckCircle2,
  ArrowUpCircle,
  Copy,
  Check,
  Terminal,
  Settings2,
} from 'lucide-react'
import { api } from '../api/client'
import { NumberInput } from './ui/NumberInput'

interface ReleaseItem {
  tagName: string
  name: string
  body: string
  publishedAt: string
  htmlUrl: string
  prerelease: boolean
}

interface UpdateStatusData {
  currentVersion: string
  latestVersion: string
  updateAvailable: boolean
  repoUrl: string
  autoCheck: boolean
  intervalMin: number
  hasToken: boolean
  lastCheckedAt: string
  lastError: string
  webhookEnabled: boolean
  releases: ReleaseItem[]
}

function formatDateRu(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function UpdatesPanel({
  onNotify,
}: {
  onNotify?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void
}) {
  const [data, setData] = useState<UpdateStatusData | null>(null)
  const [checking, setChecking] = useState(false)
  const [savingCfg, setSavingCfg] = useState(false)
  const [showConfig, setShowConfig] = useState(false)
  const [repoUrl, setRepoUrl] = useState('https://github.com/john-mavlonov/traxio')
  const [autoCheck, setAutoCheck] = useState(true)
  const [intervalMin, setIntervalMin] = useState('10')
  const [githubToken, setGithubToken] = useState('')
  const [manualCmd, setManualCmd] = useState('')
  const [copiedCmd, setCopiedCmd] = useState(false)
  const [agentStatus, setAgentStatus] = useState<{
    configured: boolean
    online: boolean
    running: boolean
    action?: string | null
    tag?: string | null
    exitCode?: number | null
    logs?: string[]
  } | null>(null)
  const [pollingAgent, setPollingAgent] = useState(false)

  const syncFromResponse = (res: UpdateStatusData) => {
    setData(res)
    setRepoUrl(res.repoUrl || 'https://github.com/john-mavlonov/traxio')
    setAutoCheck(res.autoCheck !== false)
    setIntervalMin(String(res.intervalMin || 10))
  }

  const refreshAgentStatus = () => {
    api
      .getUpdaterAgentStatus()
      .then((st) => {
        setAgentStatus(st)
        if (st.running) setPollingAgent(true)
      })
      .catch(() => {})
  }

  useEffect(() => {
    api
      .getUpdateStatus()
      .then(syncFromResponse)
      .catch(() => {})
    refreshAgentStatus()
  }, [])

  useEffect(() => {
    if (!pollingAgent) return
    const timer = window.setInterval(() => {
      api
        .getUpdaterAgentStatus()
        .then((st) => {
          setAgentStatus(st)
          if (!st.running) {
            setPollingAgent(false)
            api.getUpdateStatus().then(syncFromResponse).catch(() => {})
          }
        })
        .catch(() => {
          // Backend may be restarting during update; keep polling until it comes back
        })
    }, 1800)
    return () => window.clearInterval(timer)
  }, [pollingAgent])

  const handleCheckNow = async () => {
    setChecking(true)
    try {
      const res = await api.checkUpdatesNow()
      syncFromResponse(res)
      if (res.lastError) {
        onNotify?.(res.lastError, 'warning')
      } else if (res.updateAvailable) {
        onNotify?.(`Доступно обновление ${res.latestVersion}`, 'info')
      } else {
        onNotify?.(`Установлена актуальная версия ${res.currentVersion}`, 'success')
      }
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : 'Ошибка проверки обновлений', 'error')
    } finally {
      setChecking(false)
    }
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingCfg(true)
    try {
      const res = await api.saveUpdateConfig({
        repoUrl: repoUrl.trim(),
        autoCheck,
        intervalMin: Math.max(1, parseInt(intervalMin, 10) || 10),
        githubToken: githubToken.trim() || undefined,
      })
      syncFromResponse(res)
      setGithubToken('')
      onNotify?.('Настройки обновлений сохранены', 'success')
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Ошибка сохранения настроек', 'error')
    } finally {
      setSavingCfg(false)
    }
  }

  const handleApply = async (tag: string, action: 'update' | 'rollback') => {
    try {
      const res = await api.applyUpdate(tag, action)
      if (res.triggered) {
        setManualCmd('')
        setPollingAgent(true)
        refreshAgentStatus()
      } else {
        setManualCmd(res.command)
      }
      onNotify?.(res.message, res.triggered ? 'success' : 'info')
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Ошибка запуска обновления', 'error')
    }
  }

  const copyCommand = (cmd: string) => {
    navigator.clipboard?.writeText(cmd)
    setCopiedCmd(true)
    setTimeout(() => setCopiedCmd(false), 1800)
    onNotify?.('Команда скопирована в буфер обмена', 'success')
  }

  const current = data?.currentVersion || 'v1.0.0'
  const releases = data?.releases || []

  return (
    <div className="space-y-4">
      {/* Header Card (styled like reference screenshot) */}
      <div className="bg-[#111622] border border-[#1E2638] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#0D121D] border border-[#2C3752] flex items-center justify-center text-[#60A5FA] font-bold text-[15px]">
              TX
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[16px] font-semibold text-white">TRAXIO TDS</h3>
                {data?.updateAvailable ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#3B82F6]/15 border border-[#3B82F6]/35 text-[#93C5FD] text-[11.5px] font-medium">
                    <ArrowUpCircle className="w-3.5 h-3.5" />
                    Доступно {data.latestVersion}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#10B981]/12 border border-[#10B981]/30 text-[#34D399] text-[11.5px] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Актуальная версия
                  </span>
                )}
                {agentStatus?.online && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#10B981]/10 border border-[#10B981]/25 text-[#34D399] text-[11px] font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                    1-Click агент онлайн
                  </span>
                )}
              </div>
              <div className="text-[12px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                <span>
                  Текущая версия: <b className="font-mono text-slate-200">{current}</b>
                </span>
                <span className="text-slate-600">·</span>
                <span>
                  Автопроверка: {autoCheck ? `вкл. (раз в ${intervalMin} мин)` : 'выкл.'}
                </span>
                {data?.lastCheckedAt && !data.lastCheckedAt.startsWith('0001') && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span>
                      Проверено: {new Date(data.lastCheckedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={repoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#2C3752] text-[12.5px] font-medium leading-none text-slate-300 hover:text-white transition-colors"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
            <button
              type="button"
              onClick={() => setShowConfig((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border text-[12.5px] font-medium leading-none transition-colors cursor-pointer ${
                showConfig
                  ? 'bg-[#3B82F6]/15 border-[#3B82F6]/45 text-[#93C5FD]'
                  : 'bg-[#0D121D] border-[#1E2638] hover:border-[#2C3752] text-slate-300 hover:text-white'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Источник</span>
            </button>
            <button
              type="button"
              onClick={handleCheckNow}
              disabled={checking}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white text-[12.5px] font-medium leading-none transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Проверка...' : 'Проверить обновления'}</span>
            </button>
          </div>
        </div>

        {/* Collapsible Source & Auto-check Configuration */}
        {showConfig && (
          <form onSubmit={handleSaveConfig} className="pt-4 border-t border-[#1E2638] space-y-3.5 text-[13px]">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-slate-400 text-[12px]">URL репозитория GitHub или JSON-манифеста</label>
                <input
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  spellCheck={false}
                  placeholder="https://github.com/john-mavlonov/traxio"
                  className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12.5px] text-white focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-slate-400 text-[12px]">
                  GitHub Token (опционально, для приватного репо){data?.hasToken ? ' · сохранён' : ''}
                </label>
                <input
                  type="password"
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder={data?.hasToken ? '•••••••• (оставьте пустым чтобы не менять)' : 'ghp_...'}
                  className="w-full h-9.5 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] font-mono text-[12.5px] text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={autoCheck}
                    onChange={(e) => setAutoCheck(e.target.checked)}
                    className="accent-[#3B82F6] w-4 h-4 cursor-pointer"
                  />
                  <span>Автопроверка обновлений</span>
                </label>
                <div className="inline-flex items-center gap-2 text-slate-400 text-[12.5px]">
                  <span>Интервал:</span>
                  <NumberInput
                    size="sm"
                    value={Number(intervalMin) || 10}
                    onChange={(val) => setIntervalMin(String(val))}
                    min={1}
                    max={1440}
                    step={5}
                    suffix="мин"
                    className="w-36"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingCfg}
                className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[12.5px] font-medium leading-none cursor-pointer"
              >
                {savingCfg ? 'Сохранение...' : 'Сохранить и проверить'}
              </button>
            </div>
          </form>
        )}

        {data?.lastError && (
          <div className="p-3 rounded-xl bg-[#1A1610] border border-[#92400E]/45 text-[#F2DFC0] text-[12.5px]">
            {data.lastError}
          </div>
        )}

        {/* 1-Click Agent Setup Hint (when agent not yet installed on server) */}
        {agentStatus && !agentStatus.online && (
          <div className="p-3.5 rounded-xl bg-[#0D121D] border border-[#1E2638] flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-[12.5px] font-medium text-slate-200">
                Включите обновления в 1 клик прямо из браузера
              </div>
              <div className="text-[11.5px] text-slate-500">
                Выполните один раз на сервере — установит локальный агент (порт 9912, только Docker-сеть):
              </div>
              <code className="block pt-1 font-mono text-[11.5px] text-[#93C5FD] truncate">
                sudo bash /opt/traxio-src/deploy/install-updater-agent.sh
              </code>
            </div>
            <button
              type="button"
              onClick={() => copyCommand('sudo bash /opt/traxio-src/deploy/install-updater-agent.sh')}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#111622] border border-[#2C3752] hover:border-[#3B82F6] text-[12px] text-slate-200 cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Копировать</span>
            </button>
          </div>
        )}

        {/* Live Updater Console (when running or finished with logs) */}
        {agentStatus && (agentStatus.running || (agentStatus.logs && agentStatus.logs.length > 0)) && (
          <div className="rounded-xl bg-[#0A0D14] border border-[#2C3752] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#1E2638] bg-[#0D111A]">
              <div className="flex items-center gap-2 text-[12px] font-medium text-white">
                <Terminal className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>
                  {agentStatus.running
                    ? `Выполняется ${agentStatus.action || 'update'} ${agentStatus.tag || ''}...`
                    : agentStatus.exitCode === 0
                      ? `Готово: ${agentStatus.action || 'update'} ${agentStatus.tag || ''}`
                      : `Завершено с кодом ${agentStatus.exitCode ?? '?'}`}
                </span>
              </div>
              {!agentStatus.running && agentStatus.exitCode === 0 && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="h-7 px-3 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-[11.5px] font-semibold cursor-pointer"
                >
                  Перезагрузить интерфейс
                </button>
              )}
            </div>
            <pre className="p-3.5 max-h-56 overflow-y-auto font-mono text-[11.5px] leading-relaxed text-slate-300 whitespace-pre-wrap break-words">
              {(agentStatus.logs && agentStatus.logs.length > 0
                ? agentStatus.logs.join('\n')
                : 'Ожидание вывода агента...')}
            </pre>
          </div>
        )}

        {/* Manual CLI command bar */}
        {manualCmd && (
          <div className="p-3.5 rounded-xl bg-[#0D121D] border border-[#2C3752] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Terminal className="w-4 h-4 text-[#60A5FA] shrink-0" />
              <code className="font-mono text-[12.5px] text-[#93C5FD] truncate">{manualCmd}</code>
            </div>
            <button
              type="button"
              onClick={() => copyCommand(manualCmd)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#3B82F6] text-[12px] text-slate-200 cursor-pointer shrink-0"
            >
              {copiedCmd ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCmd ? 'Скопировано' : 'Копировать'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Releases Changelog Feed */}
      <div className="space-y-3">
        {releases.length === 0 ? (
          <div className="bg-[#111622] border border-[#1E2638] rounded-2xl p-8 text-center space-y-2">
            <p className="text-[13.5px] text-slate-300">
              Релизы в репозитории пока не опубликованы
            </p>
            <p className="text-[12px] text-slate-500">
              Как только вы создадите тег <code className="font-mono text-slate-300">v1.0.0</code> на GitHub, GitHub Actions соберёт образы GHCR и список изменений появится здесь автоматически.
            </p>
          </div>
        ) : (
          releases.map((rel) => {
            const isCurrent = rel.tagName === current
            const isNewer = !isCurrent && rel.tagName > current
            return (
              <div
                key={rel.tagName}
                className={`bg-[#111622] border rounded-2xl p-5 space-y-3 ${
                  isCurrent ? 'border-[#10B981]/35' : 'border-[#1E2638]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#1E2638]">
                  <div className="flex items-center gap-2.5">
                    <Tag className="w-4 h-4 text-[#60A5FA]" />
                    <span className="font-mono text-[14.5px] font-semibold text-white">{rel.tagName}</span>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-full bg-[#10B981]/12 text-[#34D399] text-[11px] font-medium">
                        Установлена
                      </span>
                    )}
                    {rel.prerelease && (
                      <span className="px-2 py-0.5 rounded-full bg-[#F59E0B]/12 text-[#FCD34D] text-[11px]">
                        Pre-release
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {rel.publishedAt && (
                      <span className="inline-flex items-center gap-1 text-[12px] text-slate-500">
                        <Calendar className="w-3.5 h-3.5" />
                        {formatDateRu(rel.publishedAt)}
                      </span>
                    )}
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleApply(rel.tagName, isNewer ? 'update' : 'rollback')}
                        className={`inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-[12px] font-medium leading-none cursor-pointer ${
                          isNewer
                            ? 'bg-[#3B82F6] hover:bg-[#2563EB] text-white'
                            : 'bg-[#0D121D] border border-[#2C3752] hover:border-[#F59E0B]/60 text-slate-300 hover:text-[#FCD34D]'
                        }`}
                      >
                        {isNewer ? <Download className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                        <span>{isNewer ? 'Установить' : 'Откатиться'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0D121D] border border-[#1E2638] text-[12.5px] text-slate-300 whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                  {rel.body?.trim() || 'Описание изменений не указано.'}
                </div>

                {rel.htmlUrl && (
                  <div>
                    <a
                      href={rel.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[12px] text-[#60A5FA] hover:underline"
                    >
                      <span>Полный список изменений на GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Quick VPS Management Cheat-sheet */}
      <div className="bg-[#111622] border border-[#1E2638] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-[12.5px]">
        <div className="text-slate-400">
          Ручное управление на VPS (с автобэкапом БД):{' '}
          <code className="font-mono text-slate-200">sudo traxio update</code> ·{' '}
          <code className="font-mono text-slate-200">sudo traxio rollback v1.0.0</code> ·{' '}
          <code className="font-mono text-slate-200">sudo traxio backup</code>
        </div>
        <button
          type="button"
          onClick={() => copyCommand('sudo traxio update')}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#3B82F6] text-slate-300 hover:text-white cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>Копировать update</span>
        </button>
      </div>
    </div>
  )
}
