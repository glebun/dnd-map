import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Compass,
  FolderPlus,
  Info,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react'
import { Breadcrumbs } from './components/Breadcrumbs'
import { CampaignSwitcher } from './components/CampaignSwitcher'
import { ConfirmDialog } from './components/ConfirmDialog'
import { CreateCampaignModal } from './components/CreateCampaignModal'
import { DmToolbar } from './components/DmToolbar'
import { LocationSidebar, type SidebarLocation } from './components/LocationSidebar'
import { MapCanvas, type MapFocusRequest } from './components/MapCanvas'
import { MapManagerModal } from './components/MapManagerModal'
import { MarkerEditorModal } from './components/MarkerEditorModal'
import { SearchAndFilterBar, type SearchSelection } from './components/SearchAndFilterBar'
import { LEVEL_LABELS, UI_TEXT } from './content/uiText'
import { useCampaign } from './hooks/useCampaign'
import { useLocalStudio } from './hooks/useLocalStudio'
import { useMasterMode } from './journey/masterContext'
import {
  pushMapId,
  replaceMapId,
  resetToDefaultCampaign,
  switchCampaign,
  useUrlLocation,
} from './hooks/useUrlLocation'
import type {
  Campaign,
  CampaignIndex,
  CampaignMap,
  MapMarker,
  MarkerCategory,
  MarkerCoords,
} from './types/campaign'
import type {
  ConfirmDialogState,
  DmTool,
  MarkerEditorState,
  MarkerFormData,
  MarkerFormValues,
} from './types/dm'
import type {
  DiskSaveStatus,
  LocalStudioScanResult,
  LocalStudioScanStatus,
  MapUpdatePatch,
  StudioHintState,
} from './types/localStudio'
import {
  addMarker,
  buildMarkerFromForm,
  createMarkerId,
  deleteMarker,
  moveMarker,
  updateMarker,
} from './utils/campaignEditing'
import {
  clearCampaignDraft,
  loadCampaignDraft,
  saveCampaignDraft,
  type DraftStatus,
} from './utils/campaignDraft'
import {
  addCampaignMap,
  deleteCampaignMaps,
  getMapDeletionImpact,
  updateCampaignMap,
} from './utils/campaignMapsEditing'
import { downloadCampaignJson } from './utils/downloadCampaign'
import {
  deleteCampaign,
  saveLocalCampaign,
  scanLocalCampaign,
} from './utils/localStudioApi'
import type { SearchScope } from './utils/searchMarkers'

const PRIMARY_BUTTON_CLASS =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#769fd1]/60 bg-[#769fd1] px-4 py-2.5 text-sm font-semibold text-[#132031] transition-colors hover:bg-[#92b9e8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a8c9f1]'

const SECONDARY_BUTTON_CLASS =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#4d6b90]/70 bg-[#162435]/80 px-4 py-2.5 text-sm font-medium text-[#c6d8ee] transition-colors hover:border-[#7195c2]/80 hover:bg-[#1c2f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#769fd1]'

interface Notice {
  id: number
  text: string
}

interface ConfirmDialogContent {
  title: string
  message: string
  confirmLabel: string
  tone: 'danger' | 'default'
}

function resolveConfirmDialogContent(
  dialog: ConfirmDialogState,
  campaign: Campaign,
): ConfirmDialogContent {
  if (dialog.kind === 'delete') {
    return {
      title: UI_TEXT.confirmDeleteTitle,
      message: UI_TEXT.confirmDeleteMessage.replace('{name}', dialog.markerName),
      confirmLabel: UI_TEXT.confirmDeleteAction,
      tone: 'danger',
    }
  }
  if (dialog.kind === 'reset') {
    return {
      title: UI_TEXT.confirmResetTitle,
      message: UI_TEXT.confirmResetMessage,
      confirmLabel: UI_TEXT.confirmResetAction,
      tone: 'default',
    }
  }
  if (dialog.kind === 'delete-map') {
    const map = campaign.maps.find((item) => item.id === dialog.mapId)
    const impact = getMapDeletionImpact(campaign, dialog.mapId)
    if (!map || !impact.canDelete) {
      return {
        title: UI_TEXT.confirmDeleteMapTitle,
        message: UI_TEXT.studioMapDeleteError,
        confirmLabel: UI_TEXT.confirmDeleteMapAction,
        tone: 'danger',
      }
    }
    let message =
      impact.descendantCount > 0
        ? UI_TEXT.confirmDeleteMapCascade
            .replace('{name}', map.name)
            .replace('{count}', String(impact.descendantCount))
        : UI_TEXT.confirmDeleteMapSimple.replace('{name}', map.name)
    if (impact.affectedPortalCount > 0) {
      message += ` ${UI_TEXT.confirmDeleteMapPortals.replace('{count}', String(impact.affectedPortalCount))}`
    }
    return {
      title: UI_TEXT.confirmDeleteMapTitle,
      message,
      confirmLabel: UI_TEXT.confirmDeleteMapAction,
      tone: 'danger',
    }
  }
  return {
    title: UI_TEXT.confirmDeleteCampaignTitle,
    message: UI_TEXT.confirmDeleteCampaignMessage.replace('{name}', dialog.campaignName),
    confirmLabel: UI_TEXT.confirmDeleteCampaignAction,
    tone: 'danger',
  }
}

function createFormValues(coords: MarkerCoords): MarkerFormValues {
  return {
    name: '',
    category: 'poi',
    type: 'poi',
    targetMapId: '',
    shortDesc: '',
    fullDesc: '',
    dmNotes: '',
    hidden: false,
    y: String(coords[0]),
    x: String(coords[1]),
    image: '',
  }
}

function formValuesFromMarker(marker: MapMarker, currentMap: CampaignMap): MarkerFormValues {
  const targetMapId =
    marker.type === 'portal' && marker.targetMapId && marker.targetMapId !== currentMap.id
      ? marker.targetMapId
      : ''
  return {
    name: marker.name,
    category: marker.category,
    type: marker.type,
    targetMapId,
    shortDesc: marker.shortDesc,
    fullDesc: marker.fullDesc,
    dmNotes: marker.dmNotes,
    hidden: marker.hidden,
    y: String(marker.coords[0]),
    x: String(marker.coords[1]),
    image: marker.image ?? '',
  }
}

// ---------------------------------------------------------------------------
// Экран состояния загрузки / ошибки загрузки кампейна
// ---------------------------------------------------------------------------

interface StatusScreenProps {
  icon: ReactElement
  title: string
  role: 'status' | 'alert'
  children?: ReactNode
  actions?: ReactNode
}

function StatusScreen({
  icon,
  title,
  role,
  children,
  actions,
}: StatusScreenProps): ReactElement {
  return (
    <div className="app-backdrop flex h-full w-full items-center justify-center p-5 sm:p-8">
      <div
        role={role}
        aria-live={role === 'alert' ? 'assertive' : 'polite'}
        className="w-full max-w-md rounded-2xl border border-[#4d6b90]/50 bg-[#121d2b]/90 p-7 text-center shadow-2xl backdrop-blur-sm sm:p-9"
      >
        <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-[#5c7fa9]/40 bg-[#172639] text-[#80a8da]">
          {icon}
        </span>
        <h1 className="mt-5 font-display text-3xl font-bold text-[#d9e6f5]">{title}</h1>
        {children}
        {actions && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{actions}</div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Рабочий экран кампейна: шапка, карта, поиск, панель локации, инструменты Мастера
// ---------------------------------------------------------------------------

interface SelectedMarkerRef {
  mapId: string
  markerId: string
}

interface CampaignExperienceProps {
  /** Исходная кампания из campaign.json — база для сброса правок. */
  campaign: Campaign
  /** Записи реестра index.json для выпадающего переключателя кампейнов. */
  campaigns: CampaignIndex['campaigns']
  requestedMapId: string | undefined
  onSwitchCampaign: (campaignId: string) => void
  /** Локальная студия доступна только в dev при успешном /__local-studio/ping. */
  localStudioAvailable: boolean
  dmMode: boolean
  studioHint: StudioHintState | null
  onDismissStudioHint: () => void
  onCampaignCreated: (campaign: Campaign) => void
  onCampaignSaved: (campaign: Campaign) => void
  onExitDmMode: () => void
}

function CampaignExperience({
  campaign,
  campaigns,
  requestedMapId,
  onSwitchCampaign,
  localStudioAvailable,
  dmMode,
  studioHint,
  onDismissStudioHint,
  onCampaignCreated,
  onCampaignSaved,
  onExitDmMode,
}: CampaignExperienceProps): ReactElement {
  // Черновик читаем синхронно при первом рендере, чтобы F5 сразу восстановил правки.
  const [draftBootstrap] = useState(() => dmMode ? loadCampaignDraft(campaign.id) : null)
  const [workingCampaign, setWorkingCampaign] = useState<Campaign>(
    () => draftBootstrap?.campaign ?? campaign,
  )
  const [isDirty, setIsDirty] = useState<boolean>(() => draftBootstrap !== null)
  const [draftStatus, setDraftStatus] = useState<DraftStatus>(() =>
    draftBootstrap ? 'saved' : 'idle',
  )
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(
    () => draftBootstrap?.savedAt ?? null,
  )
  const [notice, setNotice] = useState<Notice | null>(() =>
    draftBootstrap ? { id: 0, text: UI_TEXT.draftRestored } : null,
  )

  const [missingMapNotice, setMissingMapNotice] = useState<string | null>(null)
  const [selectedMarker, setSelectedMarker] = useState<SelectedMarkerRef | null>(null)
  const [focusRequest, setFocusRequest] = useState<MapFocusRequest | null>(null)
  const nextFocusRequestIdRef = useRef(0)

  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<SearchScope>('map')
  const [disabledCategories, setDisabledCategories] = useState<ReadonlySet<MarkerCategory>>(
    () => new Set(),
  )

  // Состояние Режима Мастера и редактора
  const [dmTool, setDmTool] = useState<DmTool>('move')
  const [markerEditor, setMarkerEditor] = useState<MarkerEditorState | null>(null)
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null)

  // Локальная студия Мастера (только dev): модалки, скан файлов, сохранение на диск
  const [createCampaignOpen, setCreateCampaignOpen] = useState(false)
  const [mapManagerOpen, setMapManagerOpen] = useState(false)
  const [scanResult, setScanResult] = useState<LocalStudioScanResult>({ maps: [], images: [] })
  const [scanStatus, setScanStatus] = useState<LocalStudioScanStatus>('idle')
  const [scanVersion, setScanVersion] = useState(0)
  const [diskSaveStatus, setDiskSaveStatus] = useState<DiskSaveStatus>('idle')
  const [diskSavedAt, setDiskSavedAt] = useState<number | null>(null)
  const [campaignDeleting, setCampaignDeleting] = useState(false)

  const showNotice = useCallback((text: string): void => {
    setNotice({ id: Date.now(), text })
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 3400)
    return () => window.clearTimeout(timer)
  }, [notice])

  // Автосохранение черновика при каждом изменении workingCampaign.
  // Пока изменений нет (isDirty === false), запись в localStorage не создаётся.
  useEffect(() => {
    if (!isDirty) return
    const result = saveCampaignDraft(workingCampaign)
    if (result.ok && typeof result.savedAt === 'number') {
      setDraftStatus('saved')
      setDraftSavedAt(result.savedAt)
    } else {
      setDraftStatus('error')
    }
  }, [workingCampaign, isDirty])

  const mapsById = useMemo(
    () => new Map(workingCampaign.maps.map((map) => [map.id, map] as const)),
    [workingCampaign.maps],
  )

  // URL (?map=...) — источник истины. Прямые ссылки, F5 и кнопки браузера
  // Назад/Вперёд меняют requestedMapId, а карта просто следует за ним.
  const requestedMap = requestedMapId !== undefined ? mapsById.get(requestedMapId) : undefined
  const currentMap =
    requestedMap ?? mapsById.get(workingCampaign.startMapId) ?? workingCampaign.maps[0]

  const applyCampaignChange = useCallback(
    (next: Campaign): boolean => {
      if (next === workingCampaign) return false
      setWorkingCampaign(next)
      setIsDirty(true)
      setDiskSaveStatus('idle')
      return true
    },
    [workingCampaign],
  )

  const navigateToMap = useCallback((mapId: string) => {
    setMissingMapNotice(null)
    setSelectedMarker(null)
    setFocusRequest(null)
    setMarkerEditor(null)
    setCreateCampaignOpen(false)
    setMapManagerOpen(false)
    setDmTool('move')
    pushMapId(mapId)
  }, [])

  // Нет ?map= или карта не найдена — открываем стартовую, заменяя запись истории
  // (replaceState), чтобы не плодить лишние шаги в кнопке «Назад».
  useEffect(() => {
    if (requestedMapId !== currentMap.id) {
      replaceMapId(currentMap.id)
    }
  }, [requestedMapId, currentMap.id])

  useEffect(() => {
    if (requestedMapId !== undefined && requestedMap === undefined) {
      setMissingMapNotice(requestedMapId)
    }
  }, [requestedMapId, requestedMap])

  // Баннер о ненайденной карте — разовое уведомление после перехода по прямой
  // ссылке. При навигации браузера (popstate) скрываем его, чтобы он не «залипал».
  useEffect(() => {
    const handlePopState = (): void => {
      setMissingMapNotice(null)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  // При смене карты (порталы, крошки, кнопки браузера) сбрасываем устаревшие
  // выделение, поиск, режим добавления и открытые диалоги. Pending-фокус для
  // целевой карты сохраняется: его mapId совпадает с новым currentMap.id.
  useEffect(() => {
    setSelectedMarker((previous) =>
      previous && previous.mapId !== currentMap.id ? null : previous,
    )
    setFocusRequest((previous) =>
      previous && previous.mapId !== currentMap.id ? null : previous,
    )
    setQuery('')
    setDmTool('move')
    setMarkerEditor(null)
    setConfirmDialog(null)
    setCreateCampaignOpen(false)
    setMapManagerOpen(false)
  }, [currentMap.id])

  const handleFocusComplete = useCallback(
    (requestId: number) => {
      if (!focusRequest || focusRequest.requestId !== requestId) return
      setSelectedMarker({ mapId: focusRequest.mapId, markerId: focusRequest.markerId })
      setFocusRequest(null)
    },
    [focusRequest],
  )

  const handleSelectMarker = useCallback(
    (markerId: string) => {
      setSelectedMarker({ mapId: currentMap.id, markerId })
    },
    [currentMap.id],
  )

  const handleMapClick = useCallback(() => {
    setSelectedMarker(null)
  }, [])

  const handleCloseSidebar = useCallback(() => {
    setSelectedMarker(null)
  }, [])

  const handleToggleCategory = useCallback((category: MarkerCategory) => {
    setDisabledCategories((previous) => {
      const next = new Set(previous)
      if (next.has(category)) next.delete(category)
      else next.add(category)
      return next
    })
  }, [])

  const handleResetCategories = useCallback(() => {
    setDisabledCategories(new Set())
  }, [])

  const handleSearchSelect = useCallback(
    (selection: SearchSelection) => {
      // Метка из результата должна быть видна на карте, даже если её категория
      // была выключена фильтром.
      setDisabledCategories((previous) => {
        if (!previous.has(selection.category)) return previous
        const next = new Set(previous)
        next.delete(selection.category)
        return next
      })

      nextFocusRequestIdRef.current += 1
      const requestId = nextFocusRequestIdRef.current
      setQuery('')

      if (selection.mapId === currentMap.id) {
        setSelectedMarker({ mapId: selection.mapId, markerId: selection.markerId })
        setFocusRequest({
          mapId: selection.mapId,
          markerId: selection.markerId,
          requestId,
        })
        return
      }

      // Глобальный поиск по другой карте: сначала меняем URL/карту, затем ставим
      // pending-фокус. MapCanvas сфокусируется только после загрузки bounds новой карты.
      setSelectedMarker(null)
      pushMapId(selection.mapId)
      setFocusRequest({
        mapId: selection.mapId,
        markerId: selection.markerId,
        requestId,
      })
    },
    [currentMap.id],
  )

  // Кнопка «Назад» и Esc: подъём к родительской карте по parentId.
  const parentId = currentMap.parentId

  // В обычном режиме скрытые метки не выбираются и не показываются в панели.
  const sidebarMarker =
    selectedMarker && selectedMarker.mapId === currentMap.id
      ? (currentMap.markers.find(
          (marker) =>
            marker.id === selectedMarker.markerId && (dmMode || !marker.hidden),
        ) ?? null)
      : null
  const sidebarLocation: SidebarLocation | null = sidebarMarker
    ? { map: currentMap, marker: sidebarMarker }
    : null
  const sidebarTargetMap =
    sidebarMarker?.type === 'portal' && sidebarMarker.targetMapId
      ? mapsById.get(sidebarMarker.targetMapId)
      : undefined
  const sidebarTargetMapName =
    sidebarTargetMap && sidebarTargetMap.id !== currentMap.id
      ? sidebarTargetMap.name
      : null
  const hasSidebarOpen = sidebarLocation !== null



  const handleDmToolChange = useCallback((tool: DmTool): void => {
    if (tool === 'add') {
      setSelectedMarker(null)
      setDmTool((previous) => (previous === 'add' ? 'move' : 'add'))
    } else {
      setDmTool('move')
    }
  }, [])

  const handleAddMarkerAt = useCallback((coords: MarkerCoords): void => {
    setDmTool('move')
    setSelectedMarker(null)
    setFocusRequest(null)
    setMarkerEditor({ key: `create:${Date.now()}`, mode: 'create', coords })
  }, [])

  const handleMarkerMove = useCallback(
    (markerId: string, coords: MarkerCoords): void => {
      const next = moveMarker(workingCampaign, currentMap.id, markerId, coords)
      applyCampaignChange(next)
    },
    [workingCampaign, currentMap.id, applyCampaignChange],
  )

  const handleEditSelected = useCallback((): void => {
    if (!sidebarMarker) return
    setMarkerEditor({
      key: `edit:${sidebarMarker.id}:${Date.now()}`,
      mode: 'edit',
      markerId: sidebarMarker.id,
    })
  }, [sidebarMarker])

  const handleDeleteSelected = useCallback((): void => {
    if (!sidebarMarker) return
    setConfirmDialog({
      kind: 'delete',
      markerId: sidebarMarker.id,
      markerName: sidebarMarker.name,
    })
  }, [sidebarMarker])

  const handleEditorCancel = useCallback((): void => {
    setMarkerEditor(null)
    setDmTool('move')
  }, [])

  const handleEditorSave = useCallback(
    (data: MarkerFormData): void => {
      if (!markerEditor) return
      if (markerEditor.mode === 'create') {
        const markerId = createMarkerId(workingCampaign)
        const next = addMarker(
          workingCampaign,
          currentMap.id,
          buildMarkerFromForm(markerId, data),
        )
        if (applyCampaignChange(next)) {
          // После создания не открываем панель, чтобы на узких экранах она
          // не перекрыла только что поставленную метку; метка сразу видна на карте.
          setSelectedMarker(null)
          showNotice(UI_TEXT.toastMarkerCreated)
        }
      } else {
        const markerId = markerEditor.markerId
        const next = updateMarker(workingCampaign, currentMap.id, markerId, data)
        if (applyCampaignChange(next)) {
          setSelectedMarker({ mapId: currentMap.id, markerId })
          showNotice(UI_TEXT.toastMarkerUpdated)
        }
      }
      setMarkerEditor(null)
      setDmTool('move')
    },
    [
      markerEditor,
      workingCampaign,
      currentMap.id,
      applyCampaignChange,
      showNotice,
    ],
  )

  const handleResetRequest = useCallback((): void => {
    if (!isDirty) return
    setConfirmDialog({ kind: 'reset' })
  }, [isDirty])

  const handleExport = useCallback((): void => {
    try {
      downloadCampaignJson(workingCampaign)
      showNotice(UI_TEXT.toastExportSuccess)
    } catch {
      showNotice(UI_TEXT.toastExportError)
    }
  }, [workingCampaign, showNotice])

  // ----- Локальная студия Мастера (только dev) --------------------------------

  const handleOpenCreateCampaign = useCallback((): void => {
    if (!localStudioAvailable) return
    setCreateCampaignOpen(true)
  }, [localStudioAvailable])

  const handleCampaignCreated = useCallback(
    (created: Campaign): void => {
      setCreateCampaignOpen(false)
      onCampaignCreated(created)
    },
    [onCampaignCreated],
  )

  const handleRefreshFiles = useCallback(async (): Promise<void> => {
    if (!localStudioAvailable) return
    setScanStatus('scanning')
    try {
      const result = await scanLocalCampaign(workingCampaign.id)
      setScanResult(result)
      setScanVersion((value) => value + 1)
      setScanStatus('idle')
      showNotice(
        UI_TEXT.studioFilesRefreshed
          .replace('{maps}', String(result.maps.length))
          .replace('{images}', String(result.images.length)),
      )
    } catch (error) {
      setScanStatus('error')
      showNotice(
        error instanceof Error && error.message ? error.message : UI_TEXT.studioScanError,
      )
    }
  }, [localStudioAvailable, workingCampaign.id, showNotice])

  const handleOpenMapManager = useCallback((): void => {
    if (!localStudioAvailable) return
    setMapManagerOpen(true)
  }, [localStudioAvailable])

  const handleRequestDeleteMap = useCallback(
    (mapId: string): void => {
      const impact = getMapDeletionImpact(workingCampaign, mapId)
      if (!impact.canDelete) return
      setConfirmDialog({ kind: 'delete-map', mapId })
    },
    [workingCampaign],
  )

  const handleRequestDeleteCampaign = useCallback((): void => {
    if (!localStudioAvailable || campaigns.length <= 1 || campaignDeleting) return
    setConfirmDialog({
      kind: 'delete-campaign',
      campaignId: workingCampaign.id,
      campaignName: workingCampaign.name,
    })
  }, [
    localStudioAvailable,
    campaigns.length,
    campaignDeleting,
    workingCampaign.id,
    workingCampaign.name,
  ])

  const handleAddCampaignMap = useCallback(
    (map: CampaignMap): void => {
      const next = addCampaignMap(workingCampaign, map)
      if (applyCampaignChange(next)) showNotice(UI_TEXT.studioMapAdded)
    },
    [workingCampaign, applyCampaignChange, showNotice],
  )

  const handleUpdateCampaignMap = useCallback(
    (mapId: string, patch: MapUpdatePatch): void => {
      const next = updateCampaignMap(workingCampaign, mapId, patch)
      if (applyCampaignChange(next)) showNotice(UI_TEXT.studioMapUpdated)
    },
    [workingCampaign, applyCampaignChange, showNotice],
  )

  const handleOpenMapFromManager = useCallback(
    (mapId: string): void => {
      setMapManagerOpen(false)
      navigateToMap(mapId)
    },
    [navigateToMap],
  )

  const handleSaveToDisk = useCallback(async (): Promise<void> => {
    if (!localStudioAvailable || diskSaveStatus === 'saving') return
    setDiskSaveStatus('saving')
    try {
      const saved = await saveLocalCampaign(workingCampaign.id, workingCampaign)
      clearCampaignDraft(workingCampaign.id)
      setWorkingCampaign(saved)
      setIsDirty(false)
      setDraftStatus('idle')
      setDraftSavedAt(null)
      setDiskSaveStatus('saved')
      setDiskSavedAt(Date.now())
      onCampaignSaved(saved)
      showNotice(UI_TEXT.studioSavedToDisk)
    } catch (error) {
      setDiskSaveStatus('error')
      showNotice(
        error instanceof Error && error.message ? error.message : UI_TEXT.studioSaveError,
      )
    }
  }, [
    localStudioAvailable,
    diskSaveStatus,
    workingCampaign,
    onCampaignSaved,
    showNotice,
  ])

  const handleConfirmDeleteMap = useCallback(
    (mapId: string): void => {
      const deletedMap = workingCampaign.maps.find((map) => map.id === mapId)
      const impact = getMapDeletionImpact(workingCampaign, mapId)
      if (!deletedMap || !impact.canDelete) return

      const result = deleteCampaignMaps(workingCampaign, mapId)
      if (result.removedMapIds.length === 0) return
      const next = result.campaign
      applyCampaignChange(next)

      if (impact.subtreeIds.has(currentMap.id)) {
        let destination = deletedMap.parentId ?? workingCampaign.startMapId
        if (!next.maps.some((map) => map.id === destination)) {
          destination = next.startMapId ?? next.maps[0]?.id ?? destination
        }
        navigateToMap(destination)
      }

      const removedCount = result.removedMapIds.length
      const removedText =
        removedCount > 1
          ? UI_TEXT.studioMapsDeletedCascade.replace('{count}', String(removedCount))
          : UI_TEXT.studioMapDeleted
      const clearedText =
        result.clearedPortalCount > 0
          ? ` ${UI_TEXT.studioMapMoveTargetCleared.replace('{count}', String(result.clearedPortalCount))}`
          : ''
      showNotice(`${removedText}${clearedText}`)
    },
    [
      workingCampaign,
      currentMap.id,
      applyCampaignChange,
      navigateToMap,
      showNotice,
    ],
  )

  const handleDeleteCampaign = useCallback(
    async (campaignId: string): Promise<void> => {
      if (!localStudioAvailable || campaignDeleting) return
      if (campaigns.length <= 1) {
        showNotice(UI_TEXT.studioDeleteCampaignUnavailable)
        return
      }
      setCampaignDeleting(true)
      try {
        const response = await deleteCampaign(campaignId)
        clearCampaignDraft(campaignId)
        const nextCampaignId =
          response.remainingCampaignIds[0] ?? response.defaultCampaignId
        if (!nextCampaignId) {
          throw new Error(UI_TEXT.studioCampaignDeleteError)
        }
        setCampaignDeleting(false)
        onSwitchCampaign(nextCampaignId)
      } catch (error) {
        setCampaignDeleting(false)
        showNotice(
          error instanceof Error && error.message
            ? error.message
            : UI_TEXT.studioCampaignDeleteError,
        )
      }
    },
    [
      localStudioAvailable,
      campaignDeleting,
      campaigns.length,
      onSwitchCampaign,
      showNotice,
    ],
  )

  const handleConfirmDialog = useCallback((): void => {
    if (!confirmDialog) return
    if (confirmDialog.kind === 'delete') {
      const markerId = confirmDialog.markerId
      const next = deleteMarker(workingCampaign, currentMap.id, markerId)
      applyCampaignChange(next)
      setSelectedMarker((previous) =>
        previous && previous.markerId === markerId ? null : previous,
      )
      setMarkerEditor((previous) =>
        previous?.mode === 'edit' && previous.markerId === markerId ? null : previous,
      )
      showNotice(UI_TEXT.toastMarkerDeleted)
      setConfirmDialog(null)
      return
    }
    if (confirmDialog.kind === 'reset') {
      clearCampaignDraft(workingCampaign.id)
      setWorkingCampaign(campaign)
      setIsDirty(false)
      setDraftStatus('idle')
      setDraftSavedAt(null)
      setDiskSaveStatus('idle')
      setDiskSavedAt(null)
      setSelectedMarker(null)
      setFocusRequest(null)
      setMarkerEditor(null)
      setDmTool('move')
      setCreateCampaignOpen(false)
      setMapManagerOpen(false)
      showNotice(UI_TEXT.toastDraftReset)
      setConfirmDialog(null)
      return
    }
    if (confirmDialog.kind === 'delete-map') {
      const mapId = confirmDialog.mapId
      setConfirmDialog(null)
      handleConfirmDeleteMap(mapId)
      return
    }
    const { campaignId } = confirmDialog
    setConfirmDialog(null)
    void handleDeleteCampaign(campaignId)
  }, [
    confirmDialog,
    currentMap.id,
    workingCampaign,
    campaign,
    applyCampaignChange,
    showNotice,
    handleConfirmDeleteMap,
    handleDeleteCampaign,
  ])

  // Значения формы: из выбранной метки или из координат клика в режиме добавления.
  const editorMarker =
    markerEditor?.mode === 'edit'
      ? (currentMap.markers.find((marker) => marker.id === markerEditor.markerId) ?? null)
      : null
  const editorInitialValues: MarkerFormValues | null = markerEditor
    ? markerEditor.mode === 'create'
      ? createFormValues(markerEditor.coords)
      : editorMarker
        ? formValuesFromMarker(editorMarker, currentMap)
        : null
    : null

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (event.repeat || event.defaultPrevented || event.isComposing) return
      if (event.altKey || event.ctrlKey || event.metaKey) return

      // 1. Подтверждение удаления/сброса закрывается первым.
      if (confirmDialog !== null) {
        event.preventDefault()
        setConfirmDialog(null)
        return
      }

      // 2. Форма редактора метки.
      if (markerEditor !== null) {
        event.preventDefault()
        setMarkerEditor(null)
        setDmTool('move')
        return
      }

      // 2a. Модальные окна Локальной студии Мастера.
      if (createCampaignOpen) {
        event.preventDefault()
        setCreateCampaignOpen(false)
        return
      }
      if (mapManagerOpen) {
        event.preventDefault()
        setMapManagerOpen(false)
        return
      }

      // 3. Открытая боковая панель закрывается (даже если фокус в поиске).
      if (hasSidebarOpen) {
        event.preventDefault()
        setSelectedMarker(null)
        return
      }

      const target = event.target
      if (target instanceof HTMLElement) {
        if (target.isContentEditable) return
        const tagName = target.tagName
        if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') return
      }

      // 4. Активный режим добавления метки отменяется без ухода с карты.
      if (dmMode && dmTool === 'add') {
        event.preventDefault()
        setDmTool('move')
        return
      }

      // 5. Иначе Esc поднимает на родительскую карту.
      if (parentId === null) return
      event.preventDefault()
      navigateToMap(parentId)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    confirmDialog,
    markerEditor,
    createCampaignOpen,
    mapManagerOpen,
    hasSidebarOpen,
    dmMode,
    dmTool,
    parentId,
    navigateToMap,
  ])

  const handleBack = (): void => {
    if (parentId !== null) navigateToMap(parentId)
  }

  const handleCampaignSelect = useCallback(
    (campaignId: string): void => {
      if (campaignId === workingCampaign.id) return
      // Панель, редактор и подтверждения принадлежат старому кампейну — закрываем
      // до перехода; сам CampaignExperience перемонтируется по key={`${campaign.id}:${masterMode}`}.
      setSelectedMarker(null)
      setMarkerEditor(null)
      setConfirmDialog(null)
      setCreateCampaignOpen(false)
      setMapManagerOpen(false)
      setFocusRequest(null)
      setQuery('')
      setDiskSaveStatus('idle')
      setDiskSavedAt(null)
      onSwitchCampaign(campaignId)
    },
    [workingCampaign.id, onSwitchCampaign],
  )

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0e1722]">
      {/* Верхняя панель навигации */}
      <header className="app-backdrop relative z-[1200] shrink-0 border-b border-[#415b7a]/55 shadow-[0_10px_30px_rgba(0,0,0,0.35)]">
        <div className="mx-auto flex w-full max-w-[1800px] items-center gap-3 px-3 py-2.5 sm:gap-4 sm:px-5">
          <div className="flex min-w-0 shrink-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#7195c2]/50 bg-[#172639] text-[#82ade1] shadow-inner">
              <Compass aria-hidden="true" className="size-5" />
            </span>
            <div className="hidden min-w-0 sm:block">
              <p className="font-display text-[21px] leading-none font-bold whitespace-nowrap text-[#ccdef3]">
                {UI_TEXT.appName}
              </p>
              <p className="mt-0.5 truncate text-[10px] tracking-[0.08em] text-[#7b96b8] uppercase">
                {workingCampaign.name}
              </p>
            </div>
          </div>

          <div
            className="mx-0.5 hidden h-8 w-px shrink-0 bg-[#415b7a]/50 sm:block"
            aria-hidden="true"
          />

          <button
            type="button"
            onClick={handleBack}
            disabled={parentId === null}
            title={parentId === null ? undefined : UI_TEXT.backHint}
            aria-label={UI_TEXT.back}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#4d6b90]/70 bg-[#162435]/80 px-2.5 py-2 text-sm font-medium text-[#c6d8ee] transition-colors hover:border-[#7195c2]/80 hover:bg-[#1c2f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#769fd1] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#4d6b90]/70 disabled:hover:bg-[#162435]/80 sm:px-3"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            <span>{UI_TEXT.back}</span>
          </button>

          <Breadcrumbs
            maps={workingCampaign.maps}
            currentMapId={currentMap.id}
            onNavigate={navigateToMap}
          />

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <CampaignSwitcher
              campaigns={campaigns}
              currentCampaignId={workingCampaign.id}
              onSelect={handleCampaignSelect}
            />
            <span className="hidden shrink-0 rounded-full border border-[#4d6b90]/60 bg-[#121e2d]/80 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#8cacd2] md:inline-flex">
              {LEVEL_LABELS[currentMap.level]}
            </span>
          </div>
        </div>
      </header>

      {missingMapNotice !== null && (
        <div
          role="status"
          aria-live="polite"
          className="relative z-[1150] flex shrink-0 items-center gap-2 border-b border-[#415a78]/50 bg-[#172639] px-4 py-2 text-sm text-[#c1d5ee] sm:px-6"
        >
          <Info aria-hidden="true" className="size-4 shrink-0 text-[#7fa7d7]" />
          <p className="min-w-0 break-words">
            {UI_TEXT.mapNotFound}{' '}
            <span className="text-[#88a1bf]">
              (запрошено:{' '}
              <code className="font-mono text-xs text-[#90b4e0]">{missingMapNotice}</code>)
            </span>
          </p>
        </div>
      )}

      {studioHint !== null && studioHint.campaignId === workingCampaign.id && (
        <div
          role="status"
          aria-live="polite"
          className="relative z-[1150] flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#415a78]/50 bg-[#172639] px-4 py-2.5 text-sm text-[#c1d5ee] sm:px-6"
        >
          <FolderPlus aria-hidden="true" className="size-4 shrink-0 text-[#7aa6db]" />
          <p className="min-w-0 flex-1 basis-[260px] break-words leading-relaxed">
            {UI_TEXT.studioCreatedHint.replace('{id}', workingCampaign.id)}
          </p>
          {localStudioAvailable && (
            <button
              type="button"
              onClick={() => {
                void handleRefreshFiles()
              }}
              disabled={scanStatus === 'scanning'}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#7aa6db]/55 bg-[#7aa6db]/12 px-2.5 py-1.5 text-xs font-semibold text-[#9bbfec] transition-colors hover:border-[#7aa6db]/80 hover:bg-[#7aa6db]/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db] disabled:cursor-wait disabled:opacity-60"
            >
              <RefreshCw
                aria-hidden="true"
                className={`size-3.5 ${scanStatus === 'scanning' ? 'animate-spin' : ''}`}
              />
              {scanStatus === 'scanning' ? UI_TEXT.studioScanning : UI_TEXT.studioRefreshFiles}
            </button>
          )}
          <button
            type="button"
            onClick={onDismissStudioHint}
            aria-label={UI_TEXT.studioDismissHint}
            title={UI_TEXT.studioDismissHint}
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#88a1bf] transition-colors hover:bg-[#1c2f45] hover:text-[#ccdef4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      )}

      <SearchAndFilterBar
        maps={workingCampaign.maps}
        currentMap={currentMap}
        dmMode={dmMode}
        query={query}
        onQueryChange={setQuery}
        scope={scope}
        onScopeChange={setScope}
        disabledCategories={disabledCategories}
        onToggleCategory={handleToggleCategory}
        onResetCategories={handleResetCategories}
        onSelectResult={handleSearchSelect}
      />

      <main className="relative min-h-0 flex-1">
        <MapCanvas
          campaign={workingCampaign}
          map={currentMap}
          focusRequest={focusRequest}
          disabledCategories={disabledCategories}
          dmMode={dmMode}
          addModeActive={dmMode && dmTool === 'add'}
          onNavigate={navigateToMap}
          onSelectMarker={handleSelectMarker}
          onMapClick={handleMapClick}
          onAddMarkerAt={handleAddMarkerAt}
          onMarkerMove={handleMarkerMove}
          onFocusComplete={handleFocusComplete}
          onResetFilters={handleResetCategories}
        />

        {dmMode && (
          <DmToolbar
            tool={dmTool}
            onToolChange={handleDmToolChange}
            isDirty={isDirty}
            draftStatus={draftStatus}
            draftSavedAt={draftSavedAt}
            onReset={handleResetRequest}
            onExport={handleExport}
            onExitDmMode={onExitDmMode}
            localStudio={localStudioAvailable}
            scanStatus={scanStatus}
            diskSaveStatus={diskSaveStatus}
            diskSavedAt={diskSavedAt}
            campaignCount={campaigns.length}
            campaignDeleting={campaignDeleting}
            onNewCampaign={handleOpenCreateCampaign}
            onRefreshFiles={() => {
              void handleRefreshFiles()
            }}
            onOpenMapManager={handleOpenMapManager}
            onSaveToDisk={() => {
              void handleSaveToDisk()
            }}
            onDeleteCampaign={handleRequestDeleteCampaign}
          />
        )}

        <LocationSidebar
          campaignId={workingCampaign.id}
          location={sidebarLocation}
          targetMapName={sidebarTargetMapName}
          dmMode={dmMode}
          onEdit={handleEditSelected}
          onDelete={handleDeleteSelected}
          onClose={handleCloseSidebar}
          onOpenTargetMap={navigateToMap}
        />
      </main>

      {markerEditor && editorInitialValues && (
        <MarkerEditorModal
          key={markerEditor.key}
          mode={markerEditor.mode}
          campaign={workingCampaign}
          currentMap={currentMap}
          initialValues={editorInitialValues}
          assetRefreshKey={scanVersion}
          onSave={handleEditorSave}
          onCancel={handleEditorCancel}
        />
      )}

      {localStudioAvailable && createCampaignOpen && (
        <CreateCampaignModal
          existingIds={campaigns.map((item) => item.id)}
          onClose={() => setCreateCampaignOpen(false)}
          onCreated={handleCampaignCreated}
        />
      )}

      {localStudioAvailable && mapManagerOpen && (
        <MapManagerModal
          campaign={workingCampaign}
          mapFiles={scanResult.maps}
          scanVersion={scanVersion}
          scanStatus={scanStatus}
          currentMapId={currentMap.id}
          onRefreshFiles={handleRefreshFiles}
          onOpenMap={handleOpenMapFromManager}
          onAddMap={handleAddCampaignMap}
          onUpdateMap={handleUpdateCampaignMap}
          onRequestDeleteMap={handleRequestDeleteMap}
          onClose={() => setMapManagerOpen(false)}
        />
      )}

      {confirmDialog && (
        (() => {
          const content = resolveConfirmDialogContent(confirmDialog, workingCampaign)
          return (
            <ConfirmDialog
              title={content.title}
              message={content.message}
              confirmLabel={content.confirmLabel}
              cancelLabel={UI_TEXT.confirmCancel}
              tone={content.tone}
              onConfirm={handleConfirmDialog}
              onCancel={() => setConfirmDialog(null)}
            />
          )
        })()
      )}

      {notice && (
        <div
          key={notice.id}
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-4 left-1/2 z-[1400] max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-full border border-[#7aa6db]/55 bg-[#131f2e]/95 px-4 py-2 text-center text-sm font-medium text-[#caddf4] shadow-[0_14px_36px_rgba(0,0,0,0.55)] backdrop-blur-md"
        >
          {notice.text}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Корень приложения: определяет кампанию по URL и загружает её
// ---------------------------------------------------------------------------

export default function App({ onExitDmMode }: { onExitDmMode: () => void }): ReactElement {
  const { campaignId: requestedCampaignId, mapId: requestedMapId } = useUrlLocation()
  const { status, campaign, index, error, retry, applySavedCampaign } =
    useCampaign(requestedCampaignId)
  const localStudio = useLocalStudio()
  const [studioHint, setStudioHint] = useState<StudioHintState | null>(null)
  const masterMode = useMasterMode()

  const handleCampaignCreated = useCallback((created: Campaign): void => {
    setStudioHint({ campaignId: created.id })
    switchCampaign(created.id)
  }, [])

  const handleDismissStudioHint = useCallback((): void => {
    setStudioHint(null)
  }, [])

  // При смене ?campaign= (переключатель или кнопки браузера) useCampaign ещё
  // хранит предыдущую кампанию до срабатывания эффекта. Не рендерим старый
  // CampaignExperience с URL новой кампании: иначе его нормализация ?map=
  // перезапишет историю браузера картой старой кампании.
  const requestedOrDefaultCampaignId = requestedCampaignId ?? index?.defaultCampaignId
  const isCampaignTransition =
    status === 'ready' &&
    campaign !== null &&
    requestedOrDefaultCampaignId !== undefined &&
    campaign.id !== requestedOrDefaultCampaignId

  if (status === 'loading' || isCampaignTransition || masterMode === null) {
    return (
      <StatusScreen
        icon={<LoaderCircle aria-hidden="true" className="size-7 animate-spin" />}
        title={UI_TEXT.loadingCampaign}
        role="status"
      >
        <p className="mt-2 text-sm text-[#91a8c4]">{UI_TEXT.appTagline}</p>
      </StatusScreen>
    )
  }

  if (status === 'error' || campaign === null) {
    const isIndexError = error?.stage === 'index'
    const title = isIndexError ? UI_TEXT.errorIndexTitle : UI_TEXT.errorCampaignTitle

    return (
      <StatusScreen
        icon={<AlertTriangle aria-hidden="true" className="size-7" />}
        title={title}
        role="alert"
        actions={
          <>
            <button type="button" onClick={retry} className={PRIMARY_BUTTON_CLASS}>
              <RotateCcw aria-hidden="true" className="size-4" />
              {UI_TEXT.retry}
            </button>
            {requestedCampaignId !== undefined && (
              <button
                type="button"
                onClick={() => resetToDefaultCampaign()}
                className={SECONDARY_BUTTON_CLASS}
              >
                {UI_TEXT.defaultCampaign}
              </button>
            )}
          </>
        }
      >
        <p className="mt-2 text-sm leading-relaxed break-words text-[#a5bbd5]">
          {error?.message ?? UI_TEXT.errorHint}
        </p>
        <p className="mt-2 text-xs text-[#6a89af]">{UI_TEXT.errorHint}</p>
      </StatusScreen>
    )
  }

  return (
    <CampaignExperience
      key={`${campaign.id}:${masterMode}`}
      campaign={campaign}
      campaigns={index?.campaigns ?? []}
      requestedMapId={requestedMapId}
      onSwitchCampaign={switchCampaign}
      localStudioAvailable={localStudio.available}
      dmMode={masterMode}
      studioHint={studioHint && studioHint.campaignId === campaign.id ? studioHint : null}
      onDismissStudioHint={handleDismissStudioHint}
      onCampaignCreated={handleCampaignCreated}
      onCampaignSaved={applySavedCampaign}
      onExitDmMode={onExitDmMode}
    />
  )
}
