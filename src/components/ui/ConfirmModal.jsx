import React, { useRef } from 'react'
import { AlertTriangle, Check, Loader2, X } from 'lucide-react'
import Modal from './Modal'

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isBusy = false,
  onConfirm,
  onCancel,
  icon: Icon = AlertTriangle,
  testId = 'confirm-modal',
}) {
  const cancelBtnRef = useRef(null)

  return (
    <Modal
      open={open}
      onClose={() => !isBusy && onCancel?.()}
      preventClose={isBusy}
      ariaLabelledBy="confirm-modal-title"
      initialFocusRef={cancelBtnRef}
      maxWidthClass="max-w-md"
      zIndexClass="z-[106]"
      testId={testId}
    >
      <div className="px-5 py-4 border-b border-beige flex items-start justify-between gap-3 bg-beige/40">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-surface text-brown border border-tan flex items-center justify-center flex-shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h2 id="confirm-modal-title" className="font-display text-lg font-bold text-ink leading-snug">
              {title}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={isBusy}
          aria-label="Close confirmation dialog"
          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-beige/40 cursor-pointer disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-5">
        <p className="text-sm text-ink leading-relaxed">{message}</p>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            className="px-4 py-2.5 min-h-[44px] rounded-xl border border-beige bg-surface text-sm font-semibold text-ink hover:bg-beige/40 cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isBusy}
            data-testid="confirm-modal-accept"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-white text-sm font-semibold shadow-xs cursor-pointer disabled:opacity-50"
          >
            {isBusy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                {confirmLabel}
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  )
}
