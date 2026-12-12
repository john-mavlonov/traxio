import { useState } from 'react'
import { Lock, User, ArrowRight, Server } from 'lucide-react'
import { api, setAuthToken } from '../api/client'
import { TraxioLogo } from '../components/ui/TraxioLogo'

interface LoginPageProps {
  backendOnline: boolean
  onSuccess: () => void
  onEnterDemo: () => void
}

export function LoginPage({ backendOnline, onSuccess, onEnterDemo }: LoginPageProps) {
  const [login, setLogin] = useState('admin')
  const [password, setPassword] = useState('admin123')
  const [totpCode, setTotpCode] = useState('')
  const [needs2fa, setNeeds2fa] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await api.login(login, password, needs2fa ? totpCode : undefined)
      if (res.requires2fa) {
        setNeeds2fa(true)
        return
      }
      if (res.token) {
        setAuthToken(res.token)
        onSuccess()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка авторизации')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0A0D14] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#111622] border border-[#1E2638] rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <TraxioLogo size="lg" />
          <p className="text-[12.5px] text-slate-400">Вход в панель управления трекером</p>
        </div>

        <div
          className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-[12px] ${
            backendOnline
              ? 'bg-[#10B981]/10 border-[#10B981]/25 text-[#10B981]'
              : 'bg-[#F59E0B]/10 border-[#F59E0B]/25 text-[#FBBF24]'
          }`}
        >
          <Server className="w-3.5 h-3.5" />
          <span>
            {backendOnline
              ? 'Production Backend (Go + ClickHouse) подключён'
              : 'Docker Backend не запущен (доступен локальный режим)'}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[12px] text-slate-400">Логин</label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                required
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-[13.5px] text-white focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] text-slate-400">Пароль</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#0D121D] border border-[#1E2638] focus:border-[#3B82F6] text-[13.5px] text-white focus:outline-none"
              />
            </div>
          </div>

          {needs2fa && (
            <div className="space-y-1.5">
              <label className="text-[12px] text-[#93C5FD]">Код 2FA (Google Authenticator)</label>
              <input
                autoFocus
                required
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full h-10 px-3 rounded-lg bg-[#0D121D] border border-[#3B82F6] font-mono text-center text-[16px] tracking-[0.35em] text-white focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="px-3 py-2 rounded-lg bg-[#1A1219] border border-[#9F1239]/55 text-[12.5px] text-[#F1D5DC]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !backendOnline}
            className="w-full flex items-center justify-center gap-2 h-10 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-45 text-white text-[13.5px] font-medium shadow-[0_0_16px_rgba(59,130,246,0.3)] transition-colors cursor-pointer"
          >
            <span>{loading ? 'Вход...' : 'Войти в TRAXIO'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {!backendOnline && (
          <button
            type="button"
            onClick={onEnterDemo}
            className="w-full h-9.5 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#2C3752] text-[12.5px] text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            Продолжить без Docker (локальный режим)
          </button>
        )}
      </div>
    </div>
  )
}
