import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { CustomSelect } from './CustomSelect'
import { DialogShell } from './DialogShell'

interface ConfirmDeleteModalProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  /** Optional domain transfer selector when deleting a domain with active campaigns */
  transferOptions?: string[]
  transferCount?: number
  onClose: () => void
  onConfirm: (transferTo?: string) => void
}

export function ConfirmDeleteModal({
  open,
  title,
  description,
  confirmLabel = 'Удалить',
  transferOptions,
  transferCount = 0,
  onClose,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const needsTransfer = transferCount > 0 && Boolean(transferOptions)
  const [target, setTarget] = useState(transferOptions?.[0] ?? '')

  const canConfirm = !needsTransfer || Boolean(target)

  return (
    <DialogShell
      open={open}
      title={title}
      onClose={onClose}
      maxWidthClass="max-w-md"
      headerIcon={
        <div className="w-8 h-8 rounded-lg bg-[#F43F5E]/15 text-[#F43F5E] flex items-center justify-center shrink-0">
          <AlertTriangle className="w-4 h-4" />
        </div>
      }
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 sm:h-9 px-4 rounded-lg bg-[#0D121D] border border-[#1E2638] text-[13px] text-slate-300 hover:text-white cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => {
              onConfirm(needsTransfer ? target || transferOptions?.[0] : undefined)
              onClose()
            }}
            className="h-10 sm:h-9 px-4 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-40 text-[13px] text-white font-medium cursor-pointer"
          >
            {needsTransfer ? 'Перенести и удалить' : confirmLabel}
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-[13px]">
        <p className="text-slate-300 leading-relaxed">{description}</p>

        {needsTransfer && (
          <div className="p-3.5 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 space-y-2.5">
            <div className="text-[12.5px] text-[#FBBF24] font-medium">
              К этому домену привязано кампаний: {transferCount}. Выберите домен, на который они будут перенесены перед удалением:
            </div>
            {transferOptions && transferOptions.length > 0 ? (
              <CustomSelect
                value={target || transferOptions[0]}
                options={transferOptions.map((d) => ({ value: d, label: d }))}
                onChange={setTarget}
              />
            ) : (
              <div className="text-[12px] text-[#FDA4AF]">
                Нет доступных доменов для переноса. Сначала припаркуйте другой домен.
              </div>
            )}
          </div>
        )}
      </div>
    </DialogShell>
  )
}
