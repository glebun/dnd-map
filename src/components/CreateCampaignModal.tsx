import { useId, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { LoaderCircle, Plus, ScrollText, Sparkles, X } from 'lucide-react'
import { UI_TEXT } from '../content/uiText'
import type { Campaign } from '../types/campaign'
import { isValidSlug, slugifyName } from '../utils/campaignMapsEditing'
import { createLocalCampaign } from '../utils/localStudioApi'

export interface CreateCampaignModalProps {
  existingIds: readonly string[]
  onClose: () => void
  /** Вызывается после успешного POST /__local-studio/campaigns. */
  onCreated: (campaign: Campaign) => void
}

interface FormErrors {
  name?: string
  id?: string
  description?: string
}

const INPUT_CLASS =
  'w-full rounded-lg border bg-[#120e0a]/90 px-3 py-2.5 text-sm text-[#f4ead7] outline-none transition-colors placeholder:text-[#bfa888]/45 focus:border-[#e3bd72]/80 focus:ring-1 focus:ring-[#e3bd72]/30 disabled:opacity-60'

const LABEL_CLASS =
  'mb-1.5 block text-[11px] font-semibold tracking-[0.13em] text-[#c3a57c] uppercase'

function fieldClass(hasError: boolean, extra = ''): string {
  return `${INPUT_CLASS} ${extra} ${hasError ? 'border-[#c56f58]/80' : 'border-[#8f6f47]/50'}`
}

export function CreateCampaignModal({
  existingIds,
  onClose,
  onCreated,
}: CreateCampaignModalProps): ReactElement {
  const titleId = useId()
  const formId = useId()
  const nameId = useId()
  const campaignIdInputId = useId()
  const descriptionId = useId()

  const [name, setName] = useState('')
  const [campaignId, setCampaignId] = useState('')
  const [description, setDescription] = useState('')
  const [idTouched, setIdTouched] = useState(false)
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function clearError(field: keyof FormErrors): void {
    setErrors((previous) => {
      if (!previous[field]) return previous
      const next = { ...previous }
      delete next[field]
      return next
    })
  }

  function handleNameChange(value: string): void {
    setName(value)
    clearError('name')
    if (!idTouched) {
      setCampaignId(slugifyName(value))
      clearError('id')
    }
  }

  function handleIdChange(value: string): void {
    setCampaignId(value)
    setIdTouched(value.length > 0)
    clearError('id')
  }

  function handleGenerateId(): void {
    setCampaignId(slugifyName(name))
    setIdTouched(false)
    clearError('id')
  }

  function validate(): FormErrors {
    const next: FormErrors = {}
    const cleanName = name.trim()
    const cleanId = campaignId.trim()
    const cleanDescription = description.trim()

    if (!cleanName) next.name = UI_TEXT.studioErrorName
    if (!cleanId || cleanId.length > 64 || !isValidSlug(cleanId)) {
      next.id = UI_TEXT.studioErrorId
    } else if (existingIds.includes(cleanId)) {
      next.id = UI_TEXT.studioErrorDuplicate
    }
    if (!cleanDescription) next.description = UI_TEXT.studioErrorDescription
    return next
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (submitting) return
    const nextErrors = validate()
    setErrors(nextErrors)
    setSubmitError(null)
    if (Object.keys(nextErrors).length > 0) return

    setSubmitting(true)
    try {
      const created = await createLocalCampaign({
        id: campaignId.trim(),
        name: name.trim(),
        description: description.trim(),
      })
      onCreated(created)
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : UI_TEXT.studioResponseError
      if (/уже существует/i.test(message)) {
        setErrors((previous) => ({ ...previous, id: UI_TEXT.studioErrorDuplicate }))
      } else {
        setSubmitError(message)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-5"
      onMouseDown={(event) => {
        if (!submitting && event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[92dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-[#b38b52]/55 bg-[#1d150f] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#b38b52]/30 bg-[#261a11]/80 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#e3bd72]/40 bg-[#2f2014] text-[#e3bd72]">
              <ScrollText aria-hidden="true" className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="text-[9px] font-semibold tracking-[0.16em] text-[#c9a46a] uppercase">
                {UI_TEXT.studioLocalBadge}
              </p>
              <h2
                id={titleId}
                className="truncate font-display text-[25px] leading-tight font-bold text-[#f8ead2] sm:text-[28px]"
              >
                {UI_TEXT.studioCreateTitle}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label={UI_TEXT.studioClose}
            title={UI_TEXT.studioClose}
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#8d7050]/45 bg-[#1b1410]/70 text-[#d9c3a1] transition-colors hover:border-[#e3bd72]/70 hover:bg-[#3a291b] hover:text-[#fff0d2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X aria-hidden="true" className="size-[18px]" />
          </button>
        </div>

        <form id={formId} onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="sidebar-scroll min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            <p className="rounded-lg border border-[#e3bd72]/25 bg-[#2b1d13]/60 px-3 py-2 text-xs leading-relaxed text-[#d9bd8d]">
              {UI_TEXT.studioCreateSubtitle}
            </p>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor={nameId} className={LABEL_CLASS}>
                  {UI_TEXT.studioFieldName}
                </label>
                <input
                  id={nameId}
                  type="text"
                  autoFocus
                  value={name}
                  disabled={submitting}
                  onChange={(event) => handleNameChange(event.target.value)}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? `${nameId}-error` : undefined}
                  className={fieldClass(Boolean(errors.name))}
                  placeholder="Например, Хроники Севера"
                />
                {errors.name && (
                  <p id={`${nameId}-error`} className="mt-1 text-xs text-[#f0a58c]">
                    {errors.name}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <label htmlFor={campaignIdInputId} className={LABEL_CLASS}>
                    {UI_TEXT.studioFieldId}
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateId}
                    disabled={submitting || name.trim().length === 0}
                    className="mb-1.5 inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[#d9b982] transition-colors hover:bg-[#3a291b] hover:text-[#fbe7bf] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e3bd72] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Sparkles aria-hidden="true" className="size-3" />
                    {UI_TEXT.studioGenerateId}
                  </button>
                </div>
                <input
                  id={campaignIdInputId}
                  type="text"
                  value={campaignId}
                  disabled={submitting}
                  onChange={(event) => handleIdChange(event.target.value)}
                  aria-invalid={Boolean(errors.id)}
                  aria-describedby={`${campaignIdInputId}-hint${errors.id ? ` ${campaignIdInputId}-error` : ''}`}
                  className={fieldClass(Boolean(errors.id), 'font-mono text-[13px]')}
                  placeholder="my-campaign"
                  autoComplete="off"
                  spellCheck={false}
                />
                <p id={`${campaignIdInputId}-hint`} className="mt-1.5 text-[11px] leading-relaxed text-[#9d876b]">
                  {UI_TEXT.studioIdHint}
                </p>
                {errors.id && (
                  <p id={`${campaignIdInputId}-error`} className="mt-1 text-xs text-[#f0a58c]">
                    {errors.id}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor={descriptionId} className={LABEL_CLASS}>
                  {UI_TEXT.studioFieldDescription}
                </label>
                <textarea
                  id={descriptionId}
                  rows={4}
                  value={description}
                  disabled={submitting}
                  onChange={(event) => {
                    setDescription(event.target.value)
                    clearError('description')
                  }}
                  aria-invalid={Boolean(errors.description)}
                  aria-describedby={errors.description ? `${descriptionId}-error` : undefined}
                  className={fieldClass(Boolean(errors.description), 'resize-y')}
                  placeholder="Кратко опишите мир и настроение кампании"
                />
                {errors.description && (
                  <p id={`${descriptionId}-error`} className="mt-1 text-xs text-[#f0a58c]">
                    {errors.description}
                  </p>
                )}
              </div>

              {submitError && (
                <p
                  role="alert"
                  className="rounded-lg border border-[#a8553f]/50 bg-[#3a1c14]/60 px-3 py-2 text-xs leading-relaxed break-words text-[#f0a58c]"
                >
                  {submitError}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[#b38b52]/30 bg-[#261a11]/80 px-4 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#8d7050]/70 bg-[#2b1d13]/80 px-4 py-2.5 text-sm font-medium text-[#f2e1c2] transition-colors hover:border-[#c9a46a]/80 hover:bg-[#3a291b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {UI_TEXT.studioCancel}
            </button>
            <button
              type="submit"
              form={formId}
              disabled={submitting}
              className="sidebar-cta inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#f2d391]/55 px-5 py-2.5 font-display text-[18px] font-bold text-[#26180b] transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7dba2] active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
            >
              {submitting ? (
                <>
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                  {UI_TEXT.studioCreating}
                </>
              ) : (
                <>
                  <Plus aria-hidden="true" className="size-4" />
                  {UI_TEXT.studioCreateAction}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
