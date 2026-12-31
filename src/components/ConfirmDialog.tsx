import { useId } from 'react'
import type { ReactElement } from 'react'
import { AlertTriangle, X } from 'lucide-react'

export interface ConfirmDialogProps {
  title: string
  message: string
  confirmLabel: string
  cancelLabel: string
  tone?: 'danger' | 'default'
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  onConfirm,
  onCancel,
}: ConfirmDialogProps): ReactElement {
  const titleId = useId()
  const messageId = useId()

  return (
    <div
      className="fixed inset-0 z-[1320] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        className="max-h-[92dvh] w-full max-w-[430px] overflow-y-auto rounded-2xl border border-[#597eac]/55 bg-[#101b28] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-start gap-3 px-5 pt-5 pb-2">
          <span
            className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full border ${
              tone === 'danger'
                ? 'border-[#c06b58]/50 bg-[#3a1a14]/80 text-[#f0a58c]'
                : 'border-[#597eac]/50 bg-[#172639] text-[#7aa6db]'
            }`}
          >
            <AlertTriangle aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="font-display text-[26px] leading-tight font-bold text-[#d5e3f5]"
            >
              {title}
            </h2>
            <p id={messageId} className="mt-2 text-sm leading-relaxed break-words text-[#9cb0c9]">
              {message}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={cancelLabel}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#88a1bf] transition-colors hover:bg-[#1c2f45] hover:text-[#ccdef4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 pt-3 pb-5">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#4d6b90]/70 bg-[#162435]/80 px-4 py-2 text-sm font-medium text-[#c6d8ee] transition-colors hover:border-[#7195c2]/80 hover:bg-[#1c2f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`inline-flex cursor-pointer items-center justify-center rounded-lg border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
              tone === 'danger'
                ? 'border-[#c56f58]/60 bg-[#a44332] text-[#ebf3fc] hover:bg-[#bf5541] focus-visible:outline-[#f0a58c]'
                : 'border-[#7aa6db]/60 bg-[#7aa6db] text-[#0f1c2b] hover:bg-[#92b9e8] focus-visible:outline-[#a8c9f1]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
