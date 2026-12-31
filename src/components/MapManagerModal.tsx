import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  AlertTriangle,
  Castle,
  Check,
  Globe2,
  ImageOff,
  Info,
  LoaderCircle,
  Map as MapIcon,
  Pencil,
  Plus,
  RefreshCw,
  Skull,
  Trash2,
  X,
} from 'lucide-react'
import { LEVEL_LABELS, UI_TEXT } from '../content/uiText'
import type { Campaign, CampaignMap, MapLevel } from '../types/campaign'
import type {
  LocalStudioScanStatus,
  MapUpdatePatch,
} from '../types/localStudio'
import {
  EDITABLE_MAP_LEVELS,
  MAP_LEVEL_RANK,
  flattenCampaignMaps,
  getAvailableMapLevels,
  getAvailableMapParents,
  isValidSlug,
  slugifyName,
  validateMapHierarchyChange,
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
  onRequestDeleteMap: (mapId: string) => void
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
  'w-full rounded-lg border bg-[#0c141d]/90 px-3 py-2 text-sm text-[#d9e4f2] outline-none transition-colors placeholder:text-[#88a1bf]/45 focus:border-[#7aa6db]/80 focus:ring-1 focus:ring-[#7aa6db]/30 disabled:cursor-not-allowed disabled:opacity-55'

const LABEL_CLASS =
  'mb-1.5 block text-[11px] font-semibold tracking-[0.13em] text-[#819cbe] uppercase'

const LEVEL_ICONS: Record<MapLevel, LucideIcon> = {
  world: Globe2,
  region: MapIcon,
  city: Castle,
  dungeon: Skull,
}

const LEVEL_TONE: Record<MapLevel, string> = {
  world: 'text-[#7aa6db]',
  region: 'text-[#93c9a5]',
  city: 'text-[#73a0d7]',
  dungeon: 'text-[#b596e8]',
}

function fieldClass(hasError: boolean, extra = ''): string {
  return `${INPUT_CLASS} ${extra} ${hasError ? 'border-[#c56f58]/80' : 'border-[#4b688b]/50'}`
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
      className={`sidebar-illustration relative overflow-hidden rounded-lg border border-[#4b688b]/45 ${className ?? 'aspect-video w-full'}`}
    >
      {broken ? (
        <div className="relative flex h-full w-full items-center justify-center text-[#527198]">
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
  const isRootMap =
    mode === 'edit' && existingMap !== null && existingMap.parentId === null
  const canEditHierarchy =
    mode === 'create' || (existingMap !== null && existingMap.parentId !== null)

  const [name, setName] = useState(existingMap?.name ?? '')
  const [mapId, setMapId] = useState(existingMap?.id ?? '')
  const [idTouched, setIdTouched] = useState(mode === 'edit')
  const [level, setLevel] = useState<MapLevel>(
    existingMap ? existingMap.level : createInitialLevel,
  )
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

  const availableLevels = useMemo<MapLevel[]>(() => {
    if (mode === 'create') return [...EDITABLE_MAP_LEVELS]
    if (!existingMap) return []
    if (existingMap.parentId === null) return [existingMap.level]
    const allowed = getAvailableMapLevels(campaign.maps, existingMap.id)
    if (allowed.includes(existingMap.level)) return allowed
    return [...allowed, existingMap.level].sort(
      (a, b) => MAP_LEVEL_RANK[a] - MAP_LEVEL_RANK[b],
    )
  }, [mode, campaign.maps, existingMap])

  const parentOptions = useMemo(
    () =>
      getAvailableMapParents(
        campaign.maps,
        existingMap?.id ?? null,
        level,
      ),
    [campaign.maps, existingMap, level],
  )

  const levelsLimited =
    mode === 'edit' &&
    existingMap !== null &&
    existingMap.parentId !== null &&
    availableLevels.length < EDITABLE_MAP_LEVELS.length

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
    const allowedParents = getAvailableMapParents(
      campaign.maps,
      existingMap?.id ?? null,
      nextLevel,
    )
    setParentId((previous) => {
      if (allowedParents.some((map) => map.id === previous)) return previous
      return allowedParents.find((map) => map.id === fallbackParentId)?.id ?? allowedParents[0]?.id ?? ''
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
          next.parent = UI_TEXT.studioErrorParentTooDeep
        }
      }
      if (level === 'world') next.level = UI_TEXT.studioErrorLevel
    } else if (existingMap && existingMap.parentId !== null) {
      const hierarchyError = validateMapHierarchyChange(campaign, existingMap.id, {
        level,
        parentId: parentId.trim().length > 0 ? parentId : null,
      })
      if (hierarchyError !== null) {
        switch (hierarchyError) {
          case 'parent-too-deep':
            next.parent = UI_TEXT.studioErrorParentTooDeep
            break
          case 'level-too-deep-for-children':
            next.level = UI_TEXT.studioErrorLevelChildren
            break
          case 'parent-cycle':
          case 'parent-self':
            next.parent = UI_TEXT.studioErrorParentCycle
            break
          case 'parent-missing':
          case 'parent-required':
            next.parent = UI_TEXT.studioErrorParent
            break
          case 'non-root-world':
          case 'root-immutable':
            next.level = UI_TEXT.studioErrorLevel
            break
          default:
            next.parent = UI_TEXT.studioErrorParent
        }
      }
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
        ...(canEditHierarchy ? { level, parentId } : {}),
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#4b688b]/30 pb-2.5">
        <h3 className="font-display text-[24px] leading-tight font-bold text-[#d5e3f5]">{title}</h3>
        {existingMap && (
          <span className="rounded-full border border-[#4b688b]/45 bg-[#0e1722]/60 px-2.5 py-1 font-mono text-[11px] text-[#93b0d3]">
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
            disabled={!canEditHierarchy}
            title={isRootMap ? UI_TEXT.studioRootLocked : undefined}
            onChange={(event) => handleLevelChange(event.target.value as MapLevel)}
            className={fieldClass(Boolean(errors.level))}
          >
            {availableLevels.map((levelOption) => (
              <option key={levelOption} value={levelOption}>
                {LEVEL_LABELS[levelOption]}
              </option>
            ))}
          </select>
          {errors.level && <p className="mt-1 text-xs text-[#f0a58c]">{errors.level}</p>}
          {isRootMap && (
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-[#9d876b]">
              <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-[#c9a46a]" />
              {UI_TEXT.studioRootLocked}
            </p>
          )}
          {levelsLimited && (
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-[#9d876b]">
              <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-[#c9a46a]" />
              {UI_TEXT.studioLevelLimitedHint}
            </p>
          )}
        </div>

        <div>
          <label htmlFor={parentInputId} className={LABEL_CLASS}>
            {UI_TEXT.studioFieldParent}
          </label>
          {canEditHierarchy ? (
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
              value={UI_TEXT.studioParentWorld}
              disabled
              title={isRootMap ? UI_TEXT.studioRootLocked : undefined}
              className={fieldClass(false)}
            />
          )}
          {errors.parent && <p className="mt-1 text-xs text-[#f0a58c]">{errors.parent}</p>}
        </div>

        <div className="sm:col-span-2">
          <label className={LABEL_CLASS}>{UI_TEXT.studioFieldMapImage}</label>
          {availableFiles.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#4b688b]/45 bg-[#0c141d]/45 p-5 text-center">
              <ImageOff aria-hidden="true" className="size-6 text-[#7195c2]" />
              <p className="font-display text-[20px] leading-tight font-semibold text-[#c3d6ed]">
                {UI_TEXT.studioNoMapFiles}
              </p>
              <p className="max-w-[420px] text-[11px] leading-relaxed text-[#7390b4]">
                public/campaigns/{campaign.id}/maps/ — {UI_TEXT.studioNoMapFilesHint}
              </p>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={scanStatus === 'scanning'}
                className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#4d6b90]/65 bg-[#162435]/80 px-3 py-1.5 text-xs font-medium text-[#c6d8ee] transition-colors hover:border-[#7195c2]/80 hover:bg-[#1c2f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db] disabled:cursor-wait disabled:opacity-60"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`size-3.5 ${scanStatus === 'scanning' ? 'animate-spin' : ''}`}
                />
                {scanStatus === 'scanning' ? UI_TEXT.studioScanning : UI_TEXT.studioRefreshFiles}
              </button>
            </div>
          ) : (
            <div className="dnd-scroll grid max-h-[230px] grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-[#4b688b]/40 bg-[#0c141d]/45 p-2 sm:grid-cols-3">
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
                    className={`group flex cursor-pointer flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db] ${
                      isSelected
                        ? 'border-[#7aa6db] bg-[#152334] ring-2 ring-[#7aa6db]/60'
                        : 'border-[#4b688b]/40 bg-[#101b28]/70 hover:border-[#7195c2]/80 hover:bg-[#152334]/70'
                    }`}
                  >
                    <span className="relative block aspect-video w-full overflow-hidden rounded-md border border-[#263f5d]/70 bg-[#0c141d]">
                      <img
                        src={url}
                        alt={fileNameOf(file)}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full border border-[#a8c9f1] bg-[#7aa6db] text-[#0f1c2b] shadow-md">
                          <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
                        </span>
                      )}
                    </span>
                    <span
                      className={`block truncate px-0.5 text-[11px] font-medium ${
                        isSelected ? 'text-[#9bbfec]' : 'text-[#a6bad2] group-hover:text-[#ccdef4]'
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
          <div className="rounded-xl border border-[#4b688b]/40 bg-[#0e1722]/55 px-3 py-2.5 text-xs">
            {detecting ? (
              <p className="flex items-center gap-2 text-[#93b0d3]">
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-[#7fa7d7]" />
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
              <p className="text-[#5f80a9]">{UI_TEXT.studioErrorMapImage}</p>
            )}

            {dimensionsChanged && existingMap && existingMap.markers.length > 0 && (
              <p className="mt-2 border-t border-[#4b688b]/25 pt-2 text-[11px] leading-relaxed text-[#93b0d3]">
                {UI_TEXT.studioMarkersRescaled}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#4b688b]/30 pt-3.5">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#4d6b90]/70 bg-[#162435]/80 px-4 py-2.5 text-sm font-medium text-[#c6d8ee] transition-colors hover:border-[#7195c2]/80 hover:bg-[#1c2f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
        >
          {UI_TEXT.studioCancel}
        </button>
        <button
          type="submit"
          disabled={detecting}
          className="sidebar-cta inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#98bdeb]/55 px-5 py-2.5 font-display text-[18px] font-bold text-[#101d2d] transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a8c9f1] active:scale-[0.99] disabled:cursor-wait disabled:opacity-65"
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
  onRequestDeleteMap,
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
        className="flex max-h-[92dvh] w-full max-w-[840px] flex-col overflow-hidden rounded-2xl border border-[#597eac]/55 bg-[#101b28] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#597eac]/30 bg-[#142030]/80 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#7aa6db]/40 bg-[#172639] text-[#7aa6db]">
              <MapIcon aria-hidden="true" className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="truncate font-display text-[25px] leading-tight font-bold text-[#d5e3f5] sm:text-[28px]"
              >
                {UI_TEXT.studioMapsTitle}
              </h2>
              <p className="truncate text-[11px] tracking-[0.06em] text-[#7591b4] uppercase">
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
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#4d6b90]/65 bg-[#162435]/80 px-2.5 py-2 text-xs font-medium text-[#bed1e8] transition-colors hover:border-[#7195c2]/80 hover:bg-[#1c2f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db] disabled:cursor-wait disabled:opacity-60"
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
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-[#4d6b90]/45 bg-[#101b28]/70 text-[#a5bbd5] transition-colors hover:border-[#7aa6db]/70 hover:bg-[#1c2f45] hover:text-[#d7e7fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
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
                <h3 className="font-display text-[24px] leading-tight font-bold text-[#d5e3f5]">
                  {UI_TEXT.studioTreeTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setForm({ mode: 'create' })}
                  className="sidebar-cta inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#98bdeb]/55 px-3.5 py-2 text-xs font-bold text-[#101d2d] transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a8c9f1] active:scale-[0.99]"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {UI_TEXT.studioAddMap}
                </button>
              </div>

              {tree.length === 0 ? (
                <div className="mt-4 flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#4b688b]/45 bg-[#0c141d]/45 p-6 text-center">
                  <MapIcon aria-hidden="true" className="size-6 text-[#7195c2]" />
                  <p className="font-display text-[21px] leading-tight font-semibold text-[#c3d6ed]">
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
                            className="absolute top-4 left-0 h-[calc(100%-16px)] w-2 border-t border-l border-[#4b688b]/55"
                          />
                        )}
                        <div className="flex flex-col gap-2.5 rounded-xl border border-[#4b688b]/40 bg-[#0e1722]/55 p-2.5 sm:flex-row sm:items-center">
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
                              <span className="font-display text-[21px] leading-tight font-bold text-[#cbddf2]">
                                {map.name}
                              </span>
                              {isCurrent && (
                                <span className="rounded-full border border-[#7aa6db]/45 bg-[#7aa6db]/12 px-2 py-0.5 text-[9px] font-semibold tracking-[0.08em] text-[#97bbe8] uppercase">
                                  {UI_TEXT.studioCurrentMap}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#7390b4]">
                              <code className="font-mono text-[10.5px] text-[#93b0d3]">{map.id}</code>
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
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#7aa6db]/45 bg-[#7aa6db]/10 px-2.5 py-1.5 text-xs font-semibold text-[#9bbfec] transition-colors hover:border-[#7aa6db]/75 hover:bg-[#7aa6db]/18 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
                              >
                                <MapIcon aria-hidden="true" className="size-3.5" />
                                {UI_TEXT.studioOpenMap}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setForm({ mode: 'edit', mapId: map.id })}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#4d6b90]/60 bg-[#162435]/80 px-2.5 py-1.5 text-xs font-medium text-[#bed1e8] transition-colors hover:border-[#7195c2]/80 hover:bg-[#1c2f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
                            >
                              <Pencil aria-hidden="true" className="size-3.5" />
                              {UI_TEXT.studioEditMap}
                            </button>
                            {map.parentId !== null && (
                              <button
                                type="button"
                                onClick={() => onRequestDeleteMap(map.id)}
                                title={UI_TEXT.studioDeleteMap}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#a8553f]/55 bg-[#3a1c14]/70 px-2.5 py-1.5 text-xs font-medium text-[#f0a58c] transition-colors hover:border-[#d67a66]/80 hover:bg-[#4a2118] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0a58c]"
                              >
                                <Trash2 aria-hidden="true" className="size-3.5" />
                                {UI_TEXT.studioDeleteMap}
                              </button>
                            )}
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
