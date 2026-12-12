import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

export interface ToastItem {
  id: string
  type: ToastType
  title?: string
  message: string
}

export function ToastList({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  if (items.length === 0) return null

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 lg:right-5 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-96 pointer-events-none">
      {items.map((t) => {
        const styles =
          t.type === 'error'
            ? {
                wrap: 'bg-[#17121A]/95 border-[#9F1239]/55 text-[#F1D5DC]',
                iconWrap: 'bg-[#F43F5E]/12 text-[#FB7185]',
                title: t.title || 'Ошибка',
                Icon: AlertCircle,
              }
            : t.type === 'warning'
              ? {
                  wrap: 'bg-[#171510]/95 border-[#92400E]/55 text-[#F3E5CE]',
                  iconWrap: 'bg-[#F59E0B]/12 text-[#FBBF24]',
                  title: t.title || 'Внимание',
                  Icon: AlertTriangle,
                }
              : t.type === 'info'
                ? {
                    wrap: 'bg-[#111622]/95 border-[#1E3A5F]/65 text-[#DBEAFE]',
                    iconWrap: 'bg-[#3B82F6]/15 text-[#60A5FA]',
                    title: t.title || 'Информация',
                    Icon: Info,
                  }
                : {
                    wrap: 'bg-[#0F171A]/95 border-[#065F46]/55 text-[#D1FAE5]',
                    iconWrap: 'bg-[#10B981]/12 text-[#34D399]',
                    title: t.title || 'Готово',
                    Icon: CheckCircle2,
                  }

        const Icon = styles.Icon
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 px-3.5 py-3 rounded-xl border backdrop-blur-md shadow-2xl transition-all ${styles.wrap}`}
          >
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${styles.iconWrap}`}>
              <Icon className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[12.5px] font-semibold leading-tight">{styles.title}</div>
              <div className="text-[12.5px] opacity-90 leading-snug mt-0.5 break-words">{t.message}</div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="p-1 rounded-md opacity-60 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
