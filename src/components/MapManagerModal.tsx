import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  AlertTriangle,
  Castle,
  Check,
  Globe2,
  ImageOff,
  LoaderCircle,
  Map as MapIcon,
  Pencil,
  Plus,
  RefreshCw,
  Skull,
  X,
} from 'lucide-react'
import { LEVEL_LABELS, UI_TEXT } from '../content/uiText'
import type { Campaign, CampaignMap, MapLevel } from '../types/campaign'
import type {
  LocalStudioScanStatus,
  MapUpdatePatch,
} from '../types/localStudio'
import {
  MAP_LEVEL_RANK,
  flattenCampaignMaps,
  isValidSlug,
  slugifyName,
} from '../utils/campaignMapsEditing'
import { campaignMapImageUrl, withCacheVersion } from '../utils/campaignUrls'
import { detectImageDimensions, type ImageDimensions } from '../utils/imageDimensions'

export interface MapManagerModalProps {
  campaign: Campaign
  mapFiles: readonly string[]
  scanVersion: number
  scanStatus: LocalStudioScanStatus
  currentMapId: string
  onRefreshFiles: () => Promise<void> | void
  onOpenMap: (mapId: string) => void
  onAddMap: (map: CampaignMap) => void
  onUpdateMap: (mapId: string, patch: MapUpdatePatch) => void
  onClose: () => void
}

type MapFormState = { mode: 'create' } | { mode: 'edit'; mapId: string }

interface MapFormErrors {
  name?: string
  id?: string
  parent?: string
  level?: string
  image?: string
}

const INPUT_CLASS =
  'w-full rounded-lg border bg-[#120e0a]/90 px-3 py-2 text-sm text-[#f4ead7] outline-none transition-colors placeholder:text-[#bfa888]/45 focus:border-[#e3bd72]/80 focus:ring-1 focus:ring-[#e3bd72]/30 disabled:cursor-not-allowed disabled:opacity-55'

const LABEL_CLASS =
  'mb-1.5 block text-[11px] font-semibold tracking-[0.13em] text-[#c3a57c] uppercase'

const LEVEL_ICONS: Record<MapLevel, LucideIcon> = {
  world: Globe2,
  region: MapIcon,
  city: Castle,
  dungeon: Skull,
}

const LEVEL_TONE: Record<MapLevel, string> = {
  world: 'text-[#e3bd72]',
  region: 'text-[#93c9a5]',
  city: 'text-[#e09a6a]',
  dungeon: 'text-[#b596e8]',
}

function fieldClass(hasError: boolean, extra = ''): string {
  return `${INPUT_CLASS} ${extra} ${hasError ? 'border-[#c56f58]/80' : 'border-[#8f6f47]/50'}`
}

function fileNameOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index >= 0 ? path.slice(index + 1) : path
}

function previewUrl(campaignId: string, imagePath: string, version: number): string {
  const base = campaignMapImageUrl(campaignId, imagePath)
  return withCacheVersion(base, version) ?? base
}

function MapThumbnail({ url, alt, className }: { url: string; alt: string; className?: string }): ReactElement {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const broken = failedUrl === url
  return (
    <div
      className={`sidebar-illustration relative overflow-hidden rounded-lg border border-[#8f6f47]/45 ${className ?? 'aspect-video w-full'}`}
    >
      {broken ? (
        <div className="relative flex h-full w-full items-center justify-center text-[#8d775d]">
          <ImageOff aria-hidden="true" className="size-5" />
        </div>
      ) : (
        <img
          key={url}
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="relative z-10 h-full w-full object-cover"
          onError={() => setFailedUrl(url)}
        />
      )}
    </div>
  )
}

interface MapFormProps {
  mode: 'create' | 'edit'
  campaign: Campaign
  existingMap: CampaignMap | null
  mapFiles: readonly string[]
  scanVersion: number
  scanStatus: LocalStudioScanStatus
  onRefreshFiles: () => Promise<void> | void
  onCancel: () => void
  onAddMap: (map: CampaignMap) => void
  onUpdateMap: (mapId: string, patch: MapUpdatePatch) => void
}

function MapForm({
  mode,
  campaign,
  existingMap,
  mapFiles,
  scanVersion,
  scanStatus,
  onRefreshFiles,
  onCancel,
  onAddMap,
  onUpdateMap,
}: MapFormProps): ReactElement {
  const nameInputId = useId()
  const mapIdInputId = useId()
  const levelInputId = useId()
  const parentInputId = useId()

  const rootId = campaign.startMapId
  const rootExists = campaign.maps.some((map) => map.id === rootId)
  const fallbackParentId = rootExists ? rootId : (campaign.maps[0]?.id ?? '')
  const existingLevel: MapLevel = existingMap?.level ?? 'region'
  const createInitialLevel: MapLevel =
    existingLevel === 'world' ? 'region' : existingLevel

  const [name, setName] = useState(existingMap?.name ?? '')
  const [mapId, setMapId] = useState(existingMap?.id ?? '')
  const [idTouched, setIdTouched] = useState(mode === 'edit')
  const [level, setLevel] = useState<MapLevel>(createInitialLevel)
  const [parentId, setParentId] = useState<string>(
    existingMap ? (existingMap.parentId ?? '') : fallbackParentId,
  )
  const [selectedImage, setSelectedImage] = useState<string | null>(
    existingMap?.image ?? null,
  )
  const [dimensions, setDimensions] = useState<ImageDimensions | null>(
    existingMap ? { width: existingMap.width, height: existingMap.height } : null,
  )
  const [detecting, setDetecting] = useState(false)
  const [dimensionError, setDimensionError] = useState<string | null>(null)
  const [errors, setErrors] = useState<MapFormErrors>({})
  const detectSeqRef = useRef(0)

  useEffect(() => {
    return () => {
      detectSeqRef.current += 1
    }
  }, [])

  const availableFiles = useMemo(() => {
    const list = [...mapFiles]
    if (existingMap && !list.includes(existingMap.image)) list.unshift(existingMap.image)
    return list
  }, [mapFiles, existingMap])

  const parentOptions = useMemo(
    () =>
      campaign.maps.filter(
        (map) => MAP_LEVEL_RANK[map.level] <= MAP_LEVEL_RANK[level],
      ),
    [campaign.maps, level],
  )

  const existingParentName =
    existingMap && existingMap.parentId
      ? (campaign.maps.find((map) => map.id === existingMap.parentId)?.name ?? existingMap.parentId)
      : null

  const dimensionsChanged =
    mode === 'edit' &&
    existingMap !== null &&
    dimensions !== null &&
    (dimensions.width !== existingMap.width || dimensions.height !== existingMap.height)

  function clearError(field: keyof MapFormErrors): void {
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
    if (mode === 'create' && !idTouched) {
      setMapId(slugifyName(value))
      clearError('id')
    }
  }

  function handleMapIdChange(value: string): void {
    setMapId(value)
    setIdTouched(value.length > 0)
    clearError('id')
  }

  function handleLevelChange(nextLevel: MapLevel): void {
    setLevel(nextLevel)
    clearError('level')
    clearError('parent')
    if (mode !== 'create') return
    setParentId((previous) => {
      const allowed = campaign.maps.filter(
        (map) => MAP_LEVEL_RANK[map.level] <= MAP_LEVEL_RANK[nextLevel],
      )
      if (allowed.some((map) => map.id === previous)) return previous
      return allowed.find((map) => map.id === fallbackParentId)?.id ?? allowed[0]?.id ?? ''
    })
  }

  async function handleSelectImage(file: string): Promise<void> {
    detectSeqRef.current += 1
    const sequence = detectSeqRef.current
    setSelectedImage(file)
    setDimensions(null)
    setDimensionError(null)
    setDetecting(true)
    clearError('image')

    const url = previewUrl(campaign.id, file, scanVersion)
    try {
      const size = await detectImageDimensions(url)
      if (detectSeqRef.current !== sequence) return
      setDimensions(size)
    } catch (error) {
      if (detectSeqRef.current !== sequence) return
      setDimensions(null)
      setDimensionError(
        error instanceof Error && error.message ? error.message : UI_TEXT.studioDimensionsError,
      )
    } finally {
      if (detectSeqRef.current === sequence) setDetecting(false)
    }
  }

  function validate(): MapFormErrors {
    const next: MapFormErrors = {}
    const cleanName = name.trim()
    if (!cleanName) next.name = UI_TEXT.studioErrorMapName

    if (mode === 'create') {
      const cleanId = mapId.trim()
      if (!cleanId || cleanId.length > 64 || !isValidSlug(cleanId)) {
        next.id = UI_TEXT.studioErrorMapId
      } else if (campaign.maps.some((map) => map.id === cleanId)) {
        next.id = UI_TEXT.studioErrorMapIdDuplicate
      }

      if (!parentId || !campaign.maps.some((map) => map.id === parentId)) {
        next.parent = UI_TEXT.studioErrorParent
      } else {
        const parent = campaign.maps.find((map) => map.id === parentId)
        if (parent && MAP_LEVEL_RANK[parent.level] > MAP_LEVEL_RANK[level]) {
          next.level = UI_TEXT.studioErrorLevel
        }
      }
      if (level === 'world') next.level = UI_TEXT.studioErrorLevel
    }

    if (!selectedImage) {
      next.image = UI_TEXT.studioErrorMapImage
    } else if (!detecting && !dimensions) {
      next.image = dimensionError ?? UI_TEXT.studioDimensionsError
    }
    return next
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (detecting) return
    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    if (!selectedImage || !dimensions) return

    if (mode === 'create') {
      const cleanParentId = parentId.trim()
      if (!cleanParentId) return
      onAddMap({
        id: mapId.trim(),
        name: name.trim(),
        level,
        parentId: cleanParentId,
        image: selectedImage,
        width: dimensions.width,
        height: dimensions.height,
        markers: [],
      })
      return
    }

    if (existingMap) {
      onUpdateMap(existingMap.id, {
        name: name.trim(),
        image: selectedImage,
        width: dimensions.width,
        height: dimensions.height,
      })
    }
  }

  function handleRefresh(): void {
    void Promise.resolve(onRefreshFiles()).catch(() => {})
  }

  const title = mode === 'create' ? UI_TEXT.studioAddMapTitle : UI_TEXT.studioEditMapTitle
  const submitLabel =
    mode === 'create' ? UI_TEXT.studioAddMapAction : UI_TEXT.studioSaveMapAction

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#8f6f47]/30 pb-2.5">
        <h3 className="font-display text-[24px] leading-tight font-bold text-[#f8ead2]">{title}</h3>
        {existingMap && (
          <span className="rounded-full border border-[#8f6f47]/45 bg-[#17110c]/60 px-2.5 py-1 font-mono text-[11px] text-[#d9bd8d]">
            {existingMap.id}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className={mode === 'create' ? '' : 'sm:col-span-2'}>
          <label htmlFor={nameInputId} className={LABEL_CLASS}>
            {UI_TEXT.studioFieldMapName}
          </label>
          <input
            id={nameInputId}
            type="text"
            autoFocus
            value={name}
            onChange={(event) => handleNameChange(event.target.value)}
            aria-invalid={Boolean(errors.name)}
            className={fieldClass(Boolean(errors.name))}
            placeholder="Например, Северные земли"
          />
          {errors.name && <p className="mt-1 text-xs text-[#f0a58c]">{errors.name}</p>}
        </div>

        {mode === 'create' && (
          <div>
            <label htmlFor={mapIdInputId} className={LABEL_CLASS}>
              {UI_TEXT.studioFieldMapId}
            </label>
            <input
              id={mapIdInputId}
              type="text"
              value={mapId}
              onChange={(event) => handleMapIdChange(event.target.value)}
              aria-invalid={Boolean(errors.id)}
              className={fieldClass(Boolean(errors.id), 'font-mono text-[13px]')}
              placeholder="north-lands"
              autoComplete="off"
              spellCheck={false}
            />
            {errors.id && <p className="mt-1 text-xs text-[#f0a58c]">{errors.id}</p>}
          </div>
        )}

        <div>
          <label htmlFor={levelInputId} className={LABEL_CLASS}>
            {UI_TEXT.studioFieldLevel}
          </label>
          <select
            id={levelInputId}
            value={level}
            disabled={mode === 'edit'}
            onChange={(event) => handleLevelChange(event.target.value as MapLevel)}
            className={fieldClass(Boolean(errors.level))}
          >
            {mode === 'create' ? (
              <>
                <option value="region">{LEVEL_LABELS.region}</option>
                <option value="city">{LEVEL_LABELS.city}</option>
                <option value="dungeon">{LEVEL_LABELS.dungeon}</option>
              </>
            ) : (
              <option value={existingLevel}>{LEVEL_LABELS[existingLevel]}</option>
            )}
          </select>
          {errors.level && <p className="mt-1 text-xs text-[#f0a58c]">{errors.level}</p>}
        </div>

        <div>
          <label htmlFor={parentInputId} className={LABEL_CLASS}>
            {UI_TEXT.studioFieldParent}
          </label>
          {mode === 'create' ? (
            <select
              id={parentInputId}
              value={parentId}
              onChange={(event) => {
                setParentId(event.target.value)
                clearError('parent')
              }}
              aria-invalid={Boolean(errors.parent)}
              className={fieldClass(Boolean(errors.parent))}
            >
              {!parentOptions.some((map) => map.id === parentId) && (
                <option value="">{UI_TEXT.studioParentPlaceholder}</option>
              )}
              {parentOptions.map((map) => (
                <option key={map.id} value={map.id}>
                  {map.name} · {LEVEL_LABELS[map.level]}
                </option>
              ))}
            </select>
          ) : (
            <input
              id={parentInputId}
              type="text"
              value={existingParentName ?? '—'}
              disabled
              className={fieldClass(false)}
            />
          )}
          {errors.parent && <p className="mt-1 text-xs text-[#f0a58c]">{errors.parent}</p>}
        </div>

        <div className="sm:col-span-2">
          <label className={LABEL_CLASS}>{UI_TEXT.studioFieldMapImage}</label>
          {availableFiles.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#8f6f47]/45 bg-[#120e0a]/45 p-5 text-center">
              <ImageOff aria-hidden="true" className="size-6 text-[#c9a46a]" />
              <p className="font-display text-[20px] leading-tight font-semibold text-[#f1dfbf]">
                {UI_TEXT.studioNoMapFiles}
              </p>
              <p className="max-w-[420px] text-[11px] leading-relaxed text-[#ad977a]">
                public/campaigns/{campaign.id}/maps/ — {UI_TEXT.studioNoMapFilesHint}
              </p>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={scanStatus === 'scanning'}
                className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#8d7050]/65 bg-[#2b1d13]/80 px-3 py-1.5 text-xs font-medium text-[#f2e1c2] transition-colors hover:border-[#c9a46a]/80 hover:bg-[#3a291b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72] disabled:cursor-wait disabled:opacity-60"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`size-3.5 ${scanStatus === 'scanning' ? 'animate-spin' : ''}`}
                />
                {scanStatus === 'scanning' ? UI_TEXT.studioScanning : UI_TEXT.studioRefreshFiles}
              </button>
            </div>
          ) : (
            <div className="dnd-scroll grid max-h-[230px] grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-[#8f6f47]/40 bg-[#120e0a]/45 p-2 sm:grid-cols-3">
              {availableFiles.map((file) => {
                const isSelected = selectedImage === file
                const url = previewUrl(campaign.id, file, scanVersion)
                return (
                  <button
                    key={file}
                    type="button"
                    onClick={() => void handleSelectImage(file)}
                    aria-pressed={isSelected}
                    aria-label={fileNameOf(file)}
                    title={file}
                    className={`group flex cursor-pointer flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72] ${
                      isSelected
                        ? 'border-[#e3bd72] bg-[#2a1d12] ring-2 ring-[#e3bd72]/60'
                        : 'border-[#8f6f47]/40 bg-[#1d150f]/70 hover:border-[#c9a46a]/80 hover:bg-[#2a1d12]/70'
                    }`}
                  >
                    <span className="relative block aspect-video w-full overflow-hidden rounded-md border border-[#4e3a28]/70 bg-[#120e0a]">
                      <img
                        src={url}
                        alt={fileNameOf(file)}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full border border-[#f7dba2] bg-[#e3bd72] text-[#23160a] shadow-md">
                          <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
                        </span>
                      )}
                    </span>
                    <span
                      className={`block truncate px-0.5 text-[11px] font-medium ${
                        isSelected ? 'text-[#f3d694]' : 'text-[#d6c2a2] group-hover:text-[#f7e7c9]'
                      }`}
                    >
                      {fileNameOf(file)}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          {errors.image && <p className="mt-1 text-xs text-[#f0a58c]">{errors.image}</p>}
        </div>

        <div className="sm:col-span-2">
          <div className="rounded-xl border border-[#8f6f47]/40 bg-[#17110c]/55 px-3 py-2.5 text-xs">
            {detecting ? (
              <p className="flex items-center gap-2 text-[#d9bd8d]">
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-[#dfb877]" />
                {UI_TEXT.studioDimensionsDetecting}
              </p>
            ) : dimensions ? (
              <p className="flex items-center gap-2 font-medium text-[#b9d3ae]">
                <Check aria-hidden="true" className="size-4 text-[#9fd09a]" />
                {UI_TEXT.studioDimensionsDetected
                  .replace('{width}', String(dimensions.width))
                  .replace('{height}', String(dimensions.height))}
              </p>
            ) : dimensionError ? (
              <p role="alert" className="flex items-start gap-2 text-[#f0a58c]">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0 break-words">{dimensionError}</span>
              </p>
            ) : (
              <p className="text-[#9d876b]">{UI_TEXT.studioErrorMapImage}</p>
            )}

            {dimensionsChanged && existingMap && existingMap.markers.length > 0 && (
              <p className="mt-2 border-t border-[#8f6f47]/25 pt-2 text-[11px] leading-relaxed text-[#d9bd8d]">
                {UI_TEXT.studioMarkersRescaled}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#8f6f47]/30 pt-3.5">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#8d7050]/70 bg-[#2b1d13]/80 px-4 py-2.5 text-sm font-medium text-[#f2e1c2] transition-colors hover:border-[#c9a46a]/80 hover:bg-[#3a291b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72]"
        >
          {UI_TEXT.studioCancel}
        </button>
        <button
          type="submit"
          disabled={detecting}
          className="sidebar-cta inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#f2d391]/55 px-5 py-2.5 font-display text-[18px] font-bold text-[#26180b] transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7dba2] active:scale-[0.99] disabled:cursor-wait disabled:opacity-65"
        >
          {mode === 'create' ? (
            <Plus aria-hidden="true" className="size-4" />
          ) : (
            <Pencil aria-hidden="true" className="size-4" />
          )}
          {detecting ? UI_TEXT.studioDimensionsDetecting : submitLabel}
        </button>
      </div>
    </form>
  )
}

export function MapManagerModal({
  campaign,
  mapFiles,
  scanVersion,
  scanStatus,
  currentMapId,
  onRefreshFiles,
  onOpenMap,
  onAddMap,
  onUpdateMap,
  onClose,
}: MapManagerModalProps): ReactElement {
  const titleId = useId()
  const [form, setForm] = useState<MapFormState | null>(null)
  const tree = useMemo(() => flattenCampaignMaps(campaign.maps), [campaign.maps])

  function handleRefresh(): void {
    void Promise.resolve(onRefreshFiles()).catch(() => {})
  }

  const editingMap =
    form?.mode === 'edit'
      ? (campaign.maps.find((map) => map.id === form.mapId) ?? null)
      : null

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[92dvh] w-full max-w-[840px] flex-col overflow-hidden rounded-2xl border border-[#b38b52]/55 bg-[#1d150f] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#b38b52]/30 bg-[#261a11]/80 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#e3bd72]/40 bg-[#2f2014] text-[#e3bd72]">
              <MapIcon aria-hidden="true" className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="truncate font-display text-[25px] leading-tight font-bold text-[#f8ead2] sm:text-[28px]"
              >
                {UI_TEXT.studioMapsTitle}
              </h2>
              <p className="truncate text-[11px] tracking-[0.06em] text-[#b79a72] uppercase">
                {UI_TEXT.studioMapsSubtitle.replace('{title}', campaign.name)}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={scanStatus === 'scanning'}
              title={UI_TEXT.studioRefreshFiles}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#8d7050]/65 bg-[#2b1d13]/80 px-2.5 py-2 text-xs font-medium text-[#ecdaba] transition-colors hover:border-[#c9a46a]/80 hover:bg-[#3a291b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72] disabled:cursor-wait disabled:opacity-60"
            >
              <RefreshCw
                aria-hidden="true"
                className={`size-3.5 ${scanStatus === 'scanning' ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">
                {scanStatus === 'scanning' ? UI_TEXT.studioScanning : UI_TEXT.studioRefreshFiles}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={UI_TEXT.studioClose}
              title={UI_TEXT.studioClose}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-[#8d7050]/45 bg-[#1b1410]/70 text-[#d9c3a1] transition-colors hover:border-[#e3bd72]/70 hover:bg-[#3a291b] hover:text-[#fff0d2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72]"
            >
              <X aria-hidden="true" className="size-[18px]" />
            </button>
          </div>
        </div>

        <div className="sidebar-scroll min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-5">
          {form ? (
            <MapForm
              key={form.mode === 'edit' ? `edit:${form.mapId}` : 'create'}
              mode={form.mode}
              campaign={campaign}
              existingMap={editingMap}
              mapFiles={mapFiles}
              scanVersion={scanVersion}
              scanStatus={scanStatus}
              onRefreshFiles={onRefreshFiles}
              onCancel={() => setForm(null)}
              onAddMap={(map) => {
                onAddMap(map)
                setForm(null)
              }}
              onUpdateMap={(mapId, patch) => {
                onUpdateMap(mapId, patch)
                setForm(null)
              }}
            />
          ) : (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-[24px] leading-tight font-bold text-[#f8ead2]">
                  {UI_TEXT.studioTreeTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setForm({ mode: 'create' })}
                  className="sidebar-cta inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#f2d391]/55 px-3.5 py-2 text-xs font-bold text-[#26180b] transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7dba2] active:scale-[0.99]"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {UI_TEXT.studioAddMap}
                </button>
              </div>

              {tree.length === 0 ? (
                <div className="mt-4 flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#8f6f47]/45 bg-[#120e0a]/45 p-6 text-center">
                  <MapIcon aria-hidden="true" className="size-6 text-[#c9a46a]" />
                  <p className="font-display text-[21px] leading-tight font-semibold text-[#f1dfbf]">
                    {UI_TEXT.studioMapsEmpty}
                  </p>
                </div>
              ) : (
                <ol className="mt-4 space-y-2">
                  {tree.map(({ map, depth }) => {
                    const LevelIcon = LEVEL_ICONS[map.level]
                    const isCurrent = map.id === currentMapId
                    const parentName =
                      map.parentId !== null
                        ? (campaign.maps.find((item) => item.id === map.parentId)?.name ??
                          map.parentId)
                        : null
                    return (
                      <li
                        key={map.id}
                        style={{ marginLeft: Math.min(depth, 6) * 16 }}
                        className={depth > 0 ? 'relative pl-3' : undefined}
                      >
                        {depth > 0 && (
                          <span
                            aria-hidden="true"
                            className="absolute top-4 left-0 h-[calc(100%-16px)] w-2 border-t border-l border-[#8f6f47]/55"
                          />
                        )}
                        <div className="flex flex-col gap-2.5 rounded-xl border border-[#8f6f47]/40 bg-[#17110c]/55 p-2.5 sm:flex-row sm:items-center">
                          <MapThumbnail
                            url={previewUrl(campaign.id, map.image, scanVersion)}
                            alt={map.name}
                            className="aspect-video w-full shrink-0 sm:w-[104px]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <LevelIcon
                                aria-hidden="true"
                                className={`size-4 shrink-0 ${LEVEL_TONE[map.level]}`}
                              />
                              <span className="font-display text-[21px] leading-tight font-bold text-[#f6e5c7]">
                                {map.name}
                              </span>
                              {isCurrent && (
                                <span className="rounded-full border border-[#e3bd72]/45 bg-[#e3bd72]/12 px-2 py-0.5 text-[9px] font-semibold tracking-[0.08em] text-[#efd190] uppercase">
                                  {UI_TEXT.studioCurrentMap}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#ad977a]">
                              <code className="font-mono text-[10.5px] text-[#d9bd8d]">{map.id}</code>
                              <span aria-hidden="true">·</span>
                              <span>{LEVEL_LABELS[map.level]}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {map.width}×{map.height} px
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>меток: {map.markers.length}</span>
                              {parentName && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>родитель: {parentName}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {!isCurrent && (
                              <button
                                type="button"
                                onClick={() => onOpenMap(map.id)}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#e3bd72]/45 bg-[#e3bd72]/10 px-2.5 py-1.5 text-xs font-semibold text-[#f3d694] transition-colors hover:border-[#e3bd72]/75 hover:bg-[#e3bd72]/18 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72]"
                              >
                                <MapIcon aria-hidden="true" className="size-3.5" />
                                {UI_TEXT.studioOpenMap}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setForm({ mode: 'edit', mapId: map.id })}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#8d7050]/60 bg-[#2b1d13]/80 px-2.5 py-1.5 text-xs font-medium text-[#ecdaba] transition-colors hover:border-[#c9a46a]/80 hover:bg-[#3a291b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72]"
                            >
                              <Pencil aria-hidden="true" className="size-3.5" />
                              {UI_TEXT.studioEditMap}
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
