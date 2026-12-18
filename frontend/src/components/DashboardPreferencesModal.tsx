import { useEffect, useState } from 'react'
import { X, RotateCcw, Sliders } from 'lucide-react'
import { MultiSelect } from './ui/CustomSelect'
import {
  ALL_METRICS_OPTIONS,
  DEFAULT_DASHBOARD_PREFS,
  DEFAULT_FUNNEL_METRICS,
  FUNNEL_METRICS_OPTIONS,
  RECENT_CLICKS_COLUMNS_OPTIONS,
  TOP_ENTITIES_OPTIONS,
  type DashboardPreferences,
} from '../data/dashboardCatalog'

interface DashboardPreferencesModalProps {
  open: boolean
  preferences: DashboardPreferences
  onClose: () => void
  onApply: (next: DashboardPreferences) => void
}

export function DashboardPreferencesModal({
  open,
  preferences,
  onClose,
  onApply,
}: DashboardPreferencesModalProps) {
  const [draft, setDraft] = useState<DashboardPreferences>(preferences)

  useEffect(() => {
    if (open) setDraft(preferences)
  }, [open, preferences])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92dvh] sm:max-h-[88dvh] flex flex-col bg-[#111622] border-t sm:border border-[#2C3752] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#1E2638] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#3B82F6]/15 text-[#60A5FA] flex items-center justify-center shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-white truncate">Настройки дашборда</h2>
              <p className="text-[11.5px] text-slate-400 truncate">
                Выберите метрики, топ-блоки, колонки и поля последних кликов
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Закрыть настройки дашборда"
            onClick={onClose}
            className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
          {/* Metrics */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-semibold text-white">Метрики (KPI-блоки)</label>
              <span className="text-[11.5px] font-mono text-slate-500">
                Выбрано: {draft.metrics.length}
              </span>
            </div>
            <MultiSelect
              values={draft.metrics}
              options={ALL_METRICS_OPTIONS}
              onChange={(metrics) => setDraft({ ...draft, metrics })}
              placeholder="Выберите метрики для отображения..."
            />
          </div>

          {/* Event Funnel */}
          <div className="pt-3 border-t border-[#1E2638] space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-semibold text-white">Воронка событий (Event Funnel)</label>
              <span className="text-[11.5px] font-mono text-slate-500">
                Шагов: {(draft.funnelMetrics ?? DEFAULT_FUNNEL_METRICS).length}
              </span>
            </div>
            <MultiSelect
              values={draft.funnelMetrics ?? DEFAULT_FUNNEL_METRICS}
              options={FUNNEL_METRICS_OPTIONS}
              onChange={(funnelMetrics) => setDraft({ ...draft, funnelMetrics })}
              placeholder="Очистите список, чтобы скрыть блок воронки..."
            />
          </div>

          {/* Top Blocks */}
          <div className="pt-3 border-t border-[#1E2638] space-y-4">
            <div className="text-[13px] font-semibold text-white">Топ-блоки (Top Blocks)</div>

            <div className="space-y-1.5">
              <label className="text-[12px] text-slate-400">Сущности (Entities)</label>
              <MultiSelect
                values={draft.topEntities}
                options={TOP_ENTITIES_OPTIONS}
                onChange={(topEntities) => setDraft({ ...draft, topEntities })}
                placeholder="Кампании, Лендинги, Офферы, Страны..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] text-slate-400">Колонки топ-блоков (Columns)</label>
              <MultiSelect
                values={draft.topColumns}
                options={ALL_METRICS_OPTIONS}
                onChange={(topColumns) => setDraft({ ...draft, topColumns })}
                placeholder="Клики, Уники, Конверсии, Профит, ROI..."
              />
            </div>
          </div>

          {/* Recent Clicks */}
          <div className="pt-3 border-t border-[#1E2638] space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-semibold text-white">
                Последние клики (Recent Clicks)
              </label>
              <span className="text-[11.5px] font-mono text-slate-500">
                Колонок: {draft.recentClickColumns.length}
              </span>
            </div>
            <MultiSelect
              values={draft.recentClickColumns}
              options={RECENT_CLICKS_COLUMNS_OPTIONS}
              onChange={(recentClickColumns) => setDraft({ ...draft, recentClickColumns })}
              placeholder="Выберите колонки таблицы последних кликов..."
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-[#1E2638] bg-[#0D111A]">
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_DASHBOARD_PREFS)}
            className="inline-flex items-center gap-1.5 text-[12.5px] text-[#60A5FA] hover:text-[#93C5FD] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить по умолчанию</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-[#111622] border border-[#1E2638] hover:border-[#2C3752] text-[13px] text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => {
                onApply(draft)
                onClose()
              }}
              className="h-9 px-5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[13px] font-medium shadow-[0_0_14px_rgba(59,130,246,0.28)] transition-colors cursor-pointer"
            >
              Применить
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
