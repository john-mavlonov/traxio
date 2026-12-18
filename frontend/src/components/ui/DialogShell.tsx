import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { lockBodyScroll } from '../../utils/scrollLock'

export interface DialogShellProps {
  open: boolean
  title: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  maxWidthClass?: string
  headerIcon?: ReactNode
}

/**
 * Unified responsive modal dialog:
 * - Rendered via Portal above all page stacking contexts
 * - Constrained to dynamic viewport height (max-h-[90dvh]) so forms never overflow
 *   on short screens, landscape phones, or when the on-screen keyboard is open
 * - Scrollable body with overscroll-contain + ref-counted body scroll lock
 * - Safe-area aware bottom padding on iOS/Android
 */
export function DialogShell({
  open,
  title,
  onClose,
  children,
  footer,
  maxWidthClass = 'max-w-lg',
  headerIcon,
}: DialogShellProps) {
  useEffect(() => {
    if (!open) return
    const unlock = lockBodyScroll()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      unlock()
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4 overscroll-contain"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[92dvh] sm:max-h-[88dvh] flex flex-col bg-[#111622] border-t sm:border border-[#2C3752] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#1E2638] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {headerIcon}
            <h3 className="text-[15px] font-semibold text-white truncate">{title}</h3>
          </div>
          <button
            type="button"
            aria-label="Закрыть окно"
            onClick={onClose}
            className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#1E2638] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>

        {/* Optional Pinned Footer */}
        {footer && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-[#1E2638] bg-[#0D111A]/60 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
