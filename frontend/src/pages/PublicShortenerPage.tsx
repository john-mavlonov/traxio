import { useState } from 'react'
import { Link2, Copy, Check, ArrowRight, Sparkles, ShieldCheck, Zap, ExternalLink, AlertCircle } from 'lucide-react'
import { api } from '../api/client'

interface ShortHistoryItem {
  shortUrl: string
  originalUrl: string
  time: string
}

const HISTORY_KEY = 'linkcut_history_v1'

export function PublicShortenerPage({ is404 = false }: { is404?: boolean }) {
  const [urlInput, setUrlInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null)
  const [history, setHistory] = useState<ShortHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY)
      return saved ? (JSON.parse(saved) as ShortHistoryItem[]) : []
    } catch {
      return []
    }
  })

  const handleShorten = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!urlInput.trim()) return
    setError(null)
    setLoading(true)
    try {
      const res = await api.shortenPublicUrl(urlInput.trim())
      setResult(res.shortUrl)
      const entry: ShortHistoryItem = {
        shortUrl: res.shortUrl,
        originalUrl: res.originalUrl,
        time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
      }
      setHistory((prev) => {
        const next = [entry, ...prev.filter((x) => x.shortUrl !== res.shortUrl)].slice(0, 6)
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
        } catch {
          // ignore
        }
        return next
      })
      setUrlInput('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сократить ссылку')
    } finally {
      setLoading(false)
    }
  }

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text)
    setCopiedUrl(text)
    setTimeout(() => setCopiedUrl(null), 1600)
  }

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col">
      {/* Subtle Ambient Glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[720px] h-[360px] bg-gradient-to-r from-[#3B82F6]/15 via-[#6366F1]/15 to-[#06B6D4]/15 blur-3xl rounded-full" />
      </div>

      {/* Minimal Header (no login button!) */}
      <header className="relative z-10 max-w-5xl w-full mx-auto px-5 h-16 flex items-center justify-between">
        <a href="/" className="inline-flex items-center gap-2.5 group">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#3B82F6] to-[#6366F1] flex items-center justify-center shadow-[0_0_20px_rgba(59,130,246,0.35)]">
            <Link2 className="w-4 h-4 text-white" />
          </div>
          <span className="text-[17px] font-bold tracking-tight text-white">LinkCut</span>
        </a>
        <div className="text-[12px] text-slate-500 hidden sm:block">
          Мгновенное сокращение ссылок без регистрации
        </div>
      </header>

      {/* Main */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-12">
        {is404 ? (
          <div className="max-w-md w-full text-center space-y-5 bg-[#0E1424]/90 border border-[#1E293B] rounded-2xl p-8 shadow-2xl">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#3B82F6]/12 border border-[#3B82F6]/25 text-[#60A5FA] font-mono text-[22px] font-bold">
              404
            </div>
            <div className="space-y-1.5">
              <h1 className="text-[20px] font-bold text-white">Страница не найдена</h1>
              <p className="text-[13.5px] text-slate-400">
                Запрошенная страница не существует или ссылка устарела. Вы можете сократить новую ссылку на главной.
              </p>
            </div>
            <a
              href="/"
              className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13.5px] font-medium transition-colors"
            >
              <span>Вернуться на главную</span>
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>
        ) : (
          <div className="max-w-2xl w-full space-y-8">
            <div className="text-center space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#3B82F6]/10 border border-[#3B82F6]/25 text-[12px] text-[#93C5FD]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Быстро · Бесплатно · Без аккаунтов</span>
              </div>
              <h1 className="text-[32px] sm:text-[42px] font-bold tracking-tight text-white leading-tight">
                Короткие ссылки в{' '}
                <span className="bg-gradient-to-r from-[#60A5FA] to-[#818CF8] bg-clip-text text-transparent">
                  один клик
                </span>
              </h1>
              <p className="text-[14.5px] text-slate-400 max-w-lg mx-auto">
                Вставьте длинный URL ниже и мгновенно получите аккуратную короткую ссылку через глобальный сервис is.gd.
              </p>
            </div>

            {/* Shortener Form */}
            <form
              onSubmit={handleShorten}
              className="bg-[#0E1424]/90 border border-[#1E293B] rounded-2xl p-2.5 sm:p-3 shadow-2xl flex flex-col sm:flex-row gap-2.5"
            >
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                spellCheck={false}
                placeholder="https://example.com/very/long/url?utm_source=..."
                className="flex-1 h-12 px-4 rounded-xl bg-[#070B14] border border-[#1E293B] focus:border-[#3B82F6] text-[14px] text-white placeholder-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !urlInput.trim()}
                className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#6366F1] hover:opacity-95 disabled:opacity-45 text-white text-[14px] font-semibold leading-none shadow-[0_0_24px_rgba(59,130,246,0.3)] transition-all cursor-pointer shrink-0"
              >
                <span>{loading ? 'Сокращаем...' : 'Сократить'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {error && (
              <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#1A1219] border border-[#9F1239]/50 text-[13px] text-[#F1D5DC]">
                <AlertCircle className="w-4 h-4 text-[#FB7185] shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {result && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-[#0F1B1D] border border-[#065F46]/60">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-[12px] text-[#6EE7B7] font-medium">Готово:</span>
                  <a
                    href={result}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-[14px] text-white hover:underline truncate"
                  >
                    {result}
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copy(result)}
                    className="inline-flex items-center gap-1.5 h-8.5 px-3 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 text-[#34D399] text-[12.5px] font-medium cursor-pointer"
                  >
                    {copiedUrl === result ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedUrl === result ? 'Скопировано' : 'Копировать'}</span>
                  </button>
                  <a
                    href={result}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-lg bg-[#111622] border border-[#1E293B] text-slate-300 hover:text-white"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}

            {/* Features row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              {[
                { icon: Zap, title: 'Мгновенно', desc: 'Сокращение через API is.gd за доли секунды' },
                { icon: ShieldCheck, title: 'Приватно', desc: 'Без регистрации, паролей и лишних данных' },
                { icon: Link2, title: 'Надёжно', desc: 'Короткие ссылки работают на всех устройствах' },
              ].map((f) => {
                const Icon = f.icon
                return (
                  <div key={f.title} className="p-4 rounded-xl bg-[#0E1424]/70 border border-[#1E293B]/80 space-y-1.5">
                    <Icon className="w-4 h-4 text-[#60A5FA]" />
                    <div className="text-[13.5px] font-semibold text-white">{f.title}</div>
                    <div className="text-[12px] text-slate-400">{f.desc}</div>
                  </div>
                )
              })}
            </div>

            {/* Recent local history */}
            {history.length > 0 && (
              <div className="bg-[#0E1424]/80 border border-[#1E293B] rounded-2xl p-4 space-y-2.5">
                <div className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                  Недавние ссылки
                </div>
                <div className="divide-y divide-[#1E293B]/70">
                  {history.map((h) => (
                    <div key={h.shortUrl} className="py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                      <div className="min-w-0">
                        <div className="font-mono text-[#93C5FD]">{h.shortUrl}</div>
                        <div className="text-[11.5px] text-slate-500 truncate">{h.originalUrl}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copy(h.shortUrl)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#161E31] hover:bg-[#1E293B] text-slate-300 text-[12px] cursor-pointer shrink-0"
                      >
                        {copiedUrl === h.shortUrl ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedUrl === h.shortUrl ? 'OK' : 'Копировать'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="relative z-10 py-5 text-center text-[11.5px] text-slate-600">
        © {new Date().getFullYear()} LinkCut · Powered by is.gd API
      </footer>
    </div>
  )
}
