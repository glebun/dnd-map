import { useId, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { EyeOff, ImageOff, Images, Pencil, Plus, ScrollText, X } from 'lucide-react'
import { MARKER_CATEGORY_META } from '../content/markerCategories'
import { UI_TEXT } from '../content/uiText'
import {
  MARKER_CATEGORIES,
  type Campaign,
  type CampaignMap,
  type MarkerCategory,
  type MarkerType,
} from '../types/campaign'
import type {
  MarkerFormData,
  MarkerFormErrors,
  MarkerFormValues,
} from '../types/dm'
import { validateMarkerForm } from '../utils/campaignEditing'
import {
  campaignMarkerImageUrl,
  isExternalImageUrl,
  withCacheVersion,
} from '../utils/campaignUrls'
import { ImagePicker } from './ImagePicker'

export interface MarkerEditorModalProps {
  mode: 'create' | 'edit'
  campaign: Campaign
  currentMap: CampaignMap
  initialValues: MarkerFormValues
  /** Версия после «Обновить файлы»: перезагружает assets.json и превью в галерее. */
  assetRefreshKey?: number
  onSave: (data: MarkerFormData) => void
  onCancel: () => void
}

const INPUT_CLASS =
  'w-full rounded-lg border bg-[#0c141d]/90 px-3 py-2 text-sm text-[#d9e4f2] outline-none transition-colors placeholder:text-[#88a1bf]/45 focus:border-[#7aa6db]/80 focus:ring-1 focus:ring-[#7aa6db]/30'

const LABEL_CLASS =
  'mb-1.5 block text-[11px] font-semibold tracking-[0.13em] text-[#819cbe] uppercase'

function fieldClass(hasError: boolean, extra = ''): string {
  return `${INPUT_CLASS} ${extra} ${hasError ? 'border-[#c56f58]/80' : 'border-[#4b688b]/50'}`
}

export function MarkerEditorModal({
  mode,
  campaign,
  currentMap,
  initialValues,
  assetRefreshKey = 0,
  onSave,
  onCancel,
}: MarkerEditorModalProps): ReactElement {
  const titleId = useId()
  const formId = useId()
  const [values, setValues] = useState<MarkerFormValues>(initialValues)
  const [errors, setErrors] = useState<MarkerFormErrors>({})
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [failedPreviewUrl, setFailedPreviewUrl] = useState<string | null>(null)

  const currentImage = values.image.trim()
  const isExternalImage = currentImage.length > 0 && isExternalImageUrl(currentImage)
  const previewBase = currentImage ? campaignMarkerImageUrl(campaign.id, currentImage) : null
  const previewUrl = isExternalImage ? previewBase : withCacheVersion(previewBase, assetRefreshKey)
  const previewBroken = previewUrl !== null && failedPreviewUrl === previewUrl
  const imageDisplayName = isExternalImage
    ? currentImage
    : currentImage.includes('/')
      ? currentImage.slice(currentImage.lastIndexOf('/') + 1)
      : currentImage

  const targetMaps = campaign.maps.filter((map) => map.id !== currentMap.id)
  const coordsHint = UI_TEXT.fieldCoordsHint
    .replace('{height}', String(currentMap.height))
    .replace('{width}', String(currentMap.width))

  function updateField<K extends keyof MarkerFormValues>(
    field: K,
    value: MarkerFormValues[K],
  ): void {
    setValues((previous) => ({ ...previous, [field]: value }))
    setErrors({})
  }

  function handleSelectImage(image: string): void {
    updateField('image', image)
    setGalleryOpen(false)
  }

  function handleRemoveImage(): void {
    updateField('image', '')
    setGalleryOpen(false)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const result = validateMarkerForm(values, campaign, currentMap)
    if (!result.data) {
      setErrors(result.errors)
      return
    }
    onSave(result.data)
  }

  const title = mode === 'create' ? UI_TEXT.editorCreateTitle : UI_TEXT.editorEditTitle
  const submitLabel =
    mode === 'create' ? UI_TEXT.editorCreateAction : UI_TEXT.editorSaveAction

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[92dvh] w-full max-w-[670px] flex-col overflow-hidden rounded-2xl border border-[#597eac]/55 bg-[#101b28] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
      >
        {/* Закреплённая шапка */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#597eac]/30 bg-[#142030]/80 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#7aa6db]/40 bg-[#172639] text-[#7aa6db]">
              {mode === 'create' ? (
                <Plus aria-hidden="true" className="size-[18px]" />
              ) : (
                <Pencil aria-hidden="true" className="size-4" />
              )}
            </span>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="truncate font-display text-[25px] leading-tight font-bold text-[#d5e3f5] sm:text-[28px]"
              >
                {title}
              </h2>
              <p className="truncate text-[11px] tracking-[0.08em] text-[#7591b4] uppercase">
                {currentMap.name} · {currentMap.width}×{currentMap.height}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={UI_TEXT.editorClose}
            title={UI_TEXT.editorClose}
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#4d6b90]/45 bg-[#101b28]/70 text-[#a5bbd5] transition-colors hover:border-[#7aa6db]/70 hover:bg-[#1c2f45] hover:text-[#d7e7fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
          >
            <X aria-hidden="true" className="size-[18px]" />
          </button>
        </div>

        <form
          id={formId}
          onSubmit={handleSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="sidebar-scroll min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            {mode === 'create' && (
              <p className="mb-4 rounded-lg border border-[#7aa6db]/25 bg-[#162435]/60 px-3 py-2 text-xs leading-relaxed text-[#93b0d3]">
                {UI_TEXT.editorNewMarkerHint}
              </p>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="marker-name" className={LABEL_CLASS}>
                  {UI_TEXT.fieldName}
                </label>
                <input
                  id="marker-name"
                  type="text"
                  autoFocus
                  value={values.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'marker-name-error' : undefined}
                  className={fieldClass(Boolean(errors.name))}
                  placeholder="Например, Таверна «Три короны»"
                />
                {errors.name && (
                  <p id="marker-name-error" className="mt-1 text-xs text-[#f0a58c]">
                    {errors.name}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="marker-category" className={LABEL_CLASS}>
                  {UI_TEXT.fieldCategory}
                </label>
                <select
                  id="marker-category"
                  value={values.category}
                  onChange={(event) =>
                    updateField('category', event.target.value as MarkerCategory)
                  }
                  className={fieldClass(false)}
                >
                  {MARKER_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {MARKER_CATEGORY_META[category].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="marker-type" className={LABEL_CLASS}>
                  {UI_TEXT.fieldType}
                </label>
                <select
                  id="marker-type"
                  value={values.type}
                  onChange={(event) => updateField('type', event.target.value as MarkerType)}
                  className={fieldClass(false)}
                >
                  <option value="poi">{UI_TEXT.typePoi}</option>
                  <option value="portal">{UI_TEXT.typePortal}</option>
                </select>
              </div>

              {values.type === 'portal' && (
                <div className="sm:col-span-2">
                  <label htmlFor="marker-target-map" className={LABEL_CLASS}>
                    {UI_TEXT.fieldTargetMap}
                  </label>
                  <select
                    id="marker-target-map"
                    value={values.targetMapId}
                    onChange={(event) => updateField('targetMapId', event.target.value)}
                    aria-invalid={Boolean(errors.targetMapId)}
                    aria-describedby={errors.targetMapId ? 'marker-target-error' : undefined}
                    className={fieldClass(Boolean(errors.targetMapId))}
                  >
                    <option value="">{UI_TEXT.fieldTargetNone}</option>
                    {targetMaps.map((map) => (
                      <option key={map.id} value={map.id}>
                        {map.name}
                      </option>
                    ))}
                  </select>
                  {errors.targetMapId && (
                    <p id="marker-target-error" className="mt-1 text-xs text-[#f0a58c]">
                      {errors.targetMapId}
                    </p>
                  )}
                </div>
              )}

              <div className="sm:col-span-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className={LABEL_CLASS}>{UI_TEXT.fieldCoords}</span>
                  <span className="mb-1.5 text-[11px] text-[#5f80a9]">
                    {currentMap.width}×{currentMap.height} px
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="marker-coord-y"
                      className="mb-1 block text-xs text-[#7591b4]"
                    >
                      y
                    </label>
                    <input
                      id="marker-coord-y"
                      type="number"
                      step={1}
                      min={0}
                      max={currentMap.height}
                      value={values.y}
                      onChange={(event) => updateField('y', event.target.value)}
                      aria-invalid={Boolean(errors.coords)}
                      aria-describedby="marker-coords-hint"
                      className={fieldClass(Boolean(errors.coords))}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="marker-coord-x"
                      className="mb-1 block text-xs text-[#7591b4]"
                    >
                      x
                    </label>
                    <input
                      id="marker-coord-x"
                      type="number"
                      step={1}
                      min={0}
                      max={currentMap.width}
                      value={values.x}
                      onChange={(event) => updateField('x', event.target.value)}
                      aria-invalid={Boolean(errors.coords)}
                      aria-describedby="marker-coords-hint"
                      className={fieldClass(Boolean(errors.coords))}
                    />
                  </div>
                </div>
                <p id="marker-coords-hint" className="mt-1.5 text-[11px] text-[#5f80a9]">
                  {coordsHint}
                </p>
                {errors.coords && (
                  <p className="mt-1 text-xs text-[#f0a58c]">{errors.coords}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <span className={LABEL_CLASS}>{UI_TEXT.imageFieldTitle}</span>
                <div className="rounded-xl border border-[#4b688b]/45 bg-[#0e1722]/55 p-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="sidebar-illustration relative aspect-video w-full shrink-0 overflow-hidden rounded-lg border border-[#4b688b]/45 sm:w-[210px]">
                      {previewUrl && !previewBroken ? (
                        <img
                          key={previewUrl}
                          src={previewUrl}
                          alt={`${UI_TEXT.imageFieldTitle}: ${imageDisplayName}`}
                          loading="lazy"
                          decoding="async"
                          className="relative z-10 h-full w-full object-cover"
                          onError={() => setFailedPreviewUrl(previewUrl)}
                        />
                      ) : (
                        <div className="relative flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center text-[#5f80a9]">
                          <Images
                            aria-hidden="true"
                            strokeWidth={1.2}
                            className="size-9 opacity-60"
                          />
                          <span className="text-[10px] font-medium tracking-[0.12em] uppercase">
                            {UI_TEXT.noImage}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <p className="text-xs leading-relaxed text-[#7a95b7]">
                        {UI_TEXT.imageFieldHint}
                      </p>

                      {currentImage.length > 0 && (
                        <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-[#a6bad2]">
                          <span
                            className="max-w-full truncate font-mono text-[11px] text-[#a4bfe1]"
                            title={currentImage}
                          >
                            {imageDisplayName}
                          </span>
                          {isExternalImage && (
                            <span className="shrink-0 rounded-full border border-[#7aa6db]/45 bg-[#7aa6db]/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.08em] text-[#97bbe8] uppercase">
                              {UI_TEXT.externalBadge}
                            </span>
                          )}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setGalleryOpen((value) => !value)}
                          aria-expanded={galleryOpen}
                          className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#7aa6db]/55 bg-[#7aa6db]/10 px-3 py-2 text-xs font-semibold text-[#9bbfec] transition-colors hover:border-[#7aa6db]/80 hover:bg-[#7aa6db]/18 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
                        >
                          <Images aria-hidden="true" className="size-3.5" />
                          {UI_TEXT.chooseFromGallery}
                        </button>
                        {currentImage.length > 0 && (
                          <button
                            type="button"
                            onClick={handleRemoveImage}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#4d6b90]/55 bg-[#162435]/70 px-3 py-2 text-xs font-medium text-[#a7bbd4] transition-colors hover:border-[#7195c2]/75 hover:bg-[#1c2f45] hover:text-[#ccdef4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
                          >
                            <ImageOff aria-hidden="true" className="size-3.5" />
                            {UI_TEXT.removeImage}
                          </button>
                        )}
                      </div>

                      {errors.image && (
                        <p role="alert" className="text-xs text-[#f0a58c]">
                          {errors.image}
                        </p>
                      )}
                    </div>
                  </div>

                  {galleryOpen && (
                    <div className="mt-3">
                      <ImagePicker
                        campaignId={campaign.id}
                        selectedImage={values.image}
                        onSelect={handleSelectImage}
                        onClose={() => setGalleryOpen(false)}
                        refreshKey={assetRefreshKey}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="marker-short-desc" className={LABEL_CLASS}>
                  {UI_TEXT.fieldShortDesc}
                </label>
                <input
                  id="marker-short-desc"
                  type="text"
                  value={values.shortDesc}
                  onChange={(event) => updateField('shortDesc', event.target.value)}
                  aria-invalid={Boolean(errors.shortDesc)}
                  aria-describedby={errors.shortDesc ? 'marker-short-error' : undefined}
                  className={fieldClass(Boolean(errors.shortDesc))}
                />
                {errors.shortDesc && (
                  <p id="marker-short-error" className="mt-1 text-xs text-[#f0a58c]">
                    {errors.shortDesc}
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="marker-full-desc" className={LABEL_CLASS}>
                  {UI_TEXT.fieldFullDesc}
                </label>
                <textarea
                  id="marker-full-desc"
                  rows={4}
                  value={values.fullDesc}
                  onChange={(event) => updateField('fullDesc', event.target.value)}
                  aria-invalid={Boolean(errors.fullDesc)}
                  aria-describedby={errors.fullDesc ? 'marker-full-error' : undefined}
                  className={fieldClass(Boolean(errors.fullDesc), 'resize-y')}
                />
                {errors.fullDesc && (
                  <p id="marker-full-error" className="mt-1 text-xs text-[#f0a58c]">
                    {errors.fullDesc}
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="marker-dm-notes" className={LABEL_CLASS}>
                  <span className="inline-flex items-center gap-1.5">
                    <ScrollText aria-hidden="true" className="size-3.5 text-[#7aa6db]" />
                    {UI_TEXT.fieldDmNotes}
                  </span>
                </label>
                <div className="rounded-xl border border-[#5f88ba]/45 bg-[#152334]/85 p-2 shadow-inner">
                  <textarea
                    id="marker-dm-notes"
                    rows={3}
                    value={values.dmNotes}
                    onChange={(event) => updateField('dmNotes', event.target.value)}
                    className="w-full resize-y rounded-lg bg-transparent px-1.5 py-1 text-sm leading-relaxed text-[#c8daef] outline-none placeholder:text-[#88a1bf]/45"
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#5f80a9]">{UI_TEXT.fieldDmNotesHint}</p>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="marker-hidden"
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#4b688b]/40 bg-[#0e1722]/55 p-3"
                >
                  <input
                    id="marker-hidden"
                    type="checkbox"
                    checked={values.hidden}
                    onChange={(event) => updateField('hidden', event.target.checked)}
                    className="mt-0.5 size-4 shrink-0 cursor-pointer accent-[#7aa6db]"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-[#d9e4f2]">
                      <EyeOff aria-hidden="true" className="size-4 text-[#769fd1]" />
                      {UI_TEXT.fieldHidden}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-[#7390b4]">
                      {UI_TEXT.fieldHiddenHint}
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Закреплённый футер */}
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[#597eac]/30 bg-[#142030]/80 px-4 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#4d6b90]/70 bg-[#162435]/80 px-4 py-2.5 text-sm font-medium text-[#c6d8ee] transition-colors hover:border-[#7195c2]/80 hover:bg-[#1c2f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
            >
              {UI_TEXT.editorCancel}
            </button>
            <button
              type="submit"
              form={formId}
              className="sidebar-cta inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#98bdeb]/55 px-5 py-2.5 font-display text-[18px] font-bold text-[#101d2d] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a8c9f1] active:scale-[0.99]"
            >
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
