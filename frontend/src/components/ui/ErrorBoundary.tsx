import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
  showStack: boolean
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    error: null,
    showStack: false,
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[TRAXIO ErrorBoundary]', error, info.componentStack)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleResetUIState = () => {
    try {
      const keepKeys = new Set(['traxio_token'])
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i)
        if (k && !keepKeys.has(k)) {
          localStorage.removeItem(k)
        }
      }
    } catch {
      // ignore storage errors
    }
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div className="min-h-dvh bg-[#0A0D14] text-[#F1F5F9] flex items-center justify-center p-4">
        <div className="w-full max-w-lg bg-[#111622] border border-[#2C3752] rounded-2xl shadow-2xl p-6 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#F43F5E]/15 border border-[#F43F5E]/30 text-[#FDA4AF] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h1 className="text-[16px] font-semibold text-white">
                Произошла ошибка интерфейса
              </h1>
              <p className="text-[13px] text-slate-400 leading-relaxed">
                Компонент завершился с ошибкой. Ваши данные на сервере в безопасности — попробуйте перезагрузить страницу.
              </p>
            </div>
          </div>

          {this.state.error?.message && (
            <div className="rounded-xl bg-[#0A0D14] border border-[#1E2638] p-3 space-y-2">
              <div className="font-mono text-[12px] text-[#FDA4AF] break-words">
                {this.state.error.message}
              </div>
              {this.state.error.stack && (
                <div>
                  <button
                    type="button"
                    onClick={() => this.setState((s) => ({ showStack: !s.showStack }))}
                    className="text-[11.5px] text-slate-400 hover:text-slate-200 underline cursor-pointer"
                  >
                    {this.state.showStack ? 'Скрыть детали' : 'Показать технические детали'}
                  </button>
                  {this.state.showStack && (
                    <pre className="mt-2 max-h-44 overflow-auto text-[11px] font-mono text-slate-500 whitespace-pre-wrap break-all">
                      {this.state.error.stack}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleResetUIState}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg bg-[#0D121D] border border-[#1E2638] hover:border-[#2C3752] text-[13px] text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Сбросить настройки UI</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-[13px] font-medium text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Перезагрузить</span>
            </button>
          </div>
        </div>
      </div>
    )
  }
}
