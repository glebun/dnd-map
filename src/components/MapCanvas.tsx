import * as L from 'leaflet'
import type { DivIcon, LatLngBounds } from 'leaflet'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { AlertTriangle, LoaderCircle, MapPinOff, RotateCcw, SearchX } from 'lucide-react'
import {
  ImageOverlay,
  MapContainer,
  Marker,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { MARKER_CATEGORY_META } from '../content/markerCategories'
import { UI_TEXT } from '../content/uiText'
import type {
  Campaign,
  CampaignMap,
  MapMarker,
  MarkerCategory,
  MarkerCoords,
} from '../types/campaign'
import { markerCoordsFromLatLng } from '../utils/campaignEditing'
import { campaignMapImageUrl } from '../utils/campaignUrls'
import { getMarkerDivIcon, type MarkerIconKind } from '../utils/markerIcons'

export interface MapFocusRequest {
  mapId: string
  markerId: string
  /** Уникальный номер запроса: позволяет повторно сфокусировать ту же метку. */
  requestId: number
}

export interface MapCanvasProps {
  campaign: Campaign
  /** Текущая карта; именно она определяет image и метки. */
  map: CampaignMap
  /** Запрос фокусировки (из поиска): выполняется после загрузки bounds текущей карты. */
  focusRequest: MapFocusRequest | null
  /** Категории, скрытые пользователем на панели фильтров. */
  disabledCategories: ReadonlySet<MarkerCategory>
  /** В Режиме Мастера показываются скрытые метки, их можно перетаскивать. */
  dmMode: boolean
  /** Активен инструмент «Добавить метку»: клик по карте фиксирует координаты. */
  addModeActive: boolean
  /** Переход на другую карту (двойной клик по активному порталу). */
  onNavigate: (mapId: string) => void
  /** Одиночный клик по метке: открыть боковую панель. */
  onSelectMarker: (markerId: string) => void
  /** Клик по пустой области карты: закрыть боковую панель (вне режима добавления). */
  onMapClick: () => void
  /** Клик по карте в режиме добавления: точные координаты [y, x] в единицах карты. */
  onAddMarkerAt: (coords: MarkerCoords) => void
  /** Завершение перетаскивания метки: новые координаты [y, x], округлённые до целых. */
  onMarkerMove: (markerId: string, coords: MarkerCoords) => void
  /** Фокус выполнен: можно открыть панель и сбросить запрос миграции фокуса. */
  onFocusComplete: (requestId: number) => void
  /** Сброс всех фильтров категорий из пустого состояния карты. */
  onResetFilters: () => void
}

/** Результат new Image(): реальные размеры файла в пикселях. */
interface LoadedImage {
  mapId: string
  mapName: string
  url: string
  width: number
  height: number
}

type Position = [latitude: number, longitude: number]

type MarkerView =
  | {
      key: string
      kind: 'portal'
      marker: MapMarker
      position: Position
      targetMapId: string
    }
  | {
      key: string
      kind: 'sealed-portal' | 'poi'
      marker: MapMarker
      position: Position
    }

interface MapControllerProps {
  bounds: LatLngBounds
  imageKey: string
  /** Если для новой карты уже есть запрос фокусировки, fitBounds выполняется без анимации. */
  preferInstantFit: boolean
}

interface MapViewportProps {
  currentMap: CampaignMap
  image: LoadedImage
  showMarkers: boolean
  mapsById: ReadonlyMap<string, CampaignMap>
  disabledCategories: ReadonlySet<MarkerCategory>
  focusRequest: MapFocusRequest | null
  dmMode: boolean
  addModeActive: boolean
  onNavigate: (mapId: string) => void
  onSelectMarker: (markerId: string) => void
  onMapClick: () => void
  onAddMarkerAt: (coords: MarkerCoords) => void
  onMarkerMove: (markerId: string, coords: MarkerCoords) => void
  onFocusComplete: (requestId: number) => void
}

const PORTAL_CLICK_DELAY_MS = 240

/** Перевод координат метки [y, x] (от верхнего левого угла) в LatLng Leaflet. */
function markerPosition(marker: MapMarker, map: CampaignMap, image: LoadedImage): Position {
  const scaleX = map.width > 0 ? image.width / map.width : 1
  const scaleY = map.height > 0 ? image.height / map.height : 1
  const [y, x] = marker.coords
  // В L.CRS.Simple lat растёт вверх: верх изображения — это lat = height.
  // Поэтому координата y (от верхнего края) переводится как height - y.
  return [image.height - y * scaleY, x * scaleX]
}

function markerAccessibleLabel(
  kind: MarkerIconKind,
  marker: MapMarker,
  dmHidden: boolean,
): string {
  const category = MARKER_CATEGORY_META[marker.category].label
  const hiddenSuffix = dmHidden ? `. ${UI_TEXT.dmHiddenBadge}` : ''
  if (kind === 'portal') {
    return `${category}: ${marker.name}. ${UI_TEXT.tooltipDoubleClick}${hiddenSuffix}`
  }
  if (kind === 'sealed-portal') {
    return `${category}: ${marker.name}. ${UI_TEXT.portalPending}${hiddenSuffix}`
  }
  return `${category}: ${marker.name}${hiddenSuffix}`
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function fitBoundsOptions(animate: boolean): L.FitBoundsOptions {
  return {
    padding: [28, 28],
    animate,
    duration: 0.65,
  }
}

// ---------------------------------------------------------------------------
// Мост между React и Leaflet: камера, bounds, maxBounds, fitBounds.
// ---------------------------------------------------------------------------

function MapController({ bounds, imageKey, preferInstantFit }: MapControllerProps): null {
  const map = useMap()
  const hasFittedRef = useRef(false)
  const lastContainerSizeRef = useRef<{ width: number; height: number } | null>(null)

  useLayoutEffect(() => {
    const container = map.getContainer()
    lastContainerSizeRef.current = {
      width: container.clientWidth,
      height: container.clientHeight,
    }
    map.invalidateSize({ pan: false })
    const size = map.getSize()
    if (size.x <= 0 || size.y <= 0) return

    // Небольшой запас за пределами изображения: карту можно чуть «оттянуть»,
    // но maxBounds + maxBoundsViscosity не дают увести её далеко за край.
    map.setMaxBounds(bounds.pad(0.08))
    map.fitBounds(
      bounds,
      fitBoundsOptions(hasFittedRef.current && !prefersReducedMotion() && !preferInstantFit),
    )
    hasFittedRef.current = true
    // preferInstantFit намеренно не в зависимостях: после выполнения фокуса
    // запрос сбрасывается, и эффект не должен повторно делать fitBounds поверх flyTo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, bounds, imageKey])

  useEffect(() => {
    const container = map.getContainer()
    const observer = new ResizeObserver(() => {
      const width = container.clientWidth
      const height = container.clientHeight
      const previous = lastContainerSizeRef.current
      if (previous && previous.width === width && previous.height === height) return
      lastContainerSizeRef.current = { width, height }

      map.invalidateSize({ pan: false })
      if (!hasFittedRef.current && width > 0 && height > 0) {
        map.setMaxBounds(bounds.pad(0.08))
        map.fitBounds(bounds, fitBoundsOptions(false))
        hasFittedRef.current = true
      }
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [map, bounds])

  return null
}

// ---------------------------------------------------------------------------
// Фокусировка камеры на метке после смены карты или выбора результата поиска.
// ---------------------------------------------------------------------------

interface MapFocusControllerProps {
  bounds: LatLngBounds
  position: Position | null
  requestId: number | null
  onFocusComplete: (requestId: number) => void
}

function MapFocusController({
  bounds,
  position,
  requestId,
  onFocusComplete,
}: MapFocusControllerProps): null {
  const map = useMap()
  const lastHandledRef = useRef<number | null>(null)

  useEffect(() => {
    if (position === null || requestId === null) return
    if (lastHandledRef.current === requestId) return
    lastHandledRef.current = requestId

    const fitZoom = map.getBoundsZoom(bounds, false, L.point(28, 28))
    // Приближаем карту примерно в 2.8 раза относительно общего плана,
    // но не отдаляем, если пользователь уже рассматривал детали крупнее.
    const desiredZoom = Math.max(map.getZoom(), fitZoom + 1.5)
    const snappedZoom = Math.round(desiredZoom / 0.125) * 0.125
    const targetZoom = Math.min(
      map.getMaxZoom(),
      Math.max(map.getMinZoom(), snappedZoom),
    )

    // Фокус из поиска всегда открывает боковую панель справа. На широких
    // экранах сдвигаем центр камеры так, чтобы метка оказалась в центре
    // видимой (не перекрытой панелью) части карты.
    const viewportSize = map.getSize()
    let targetCenter: L.LatLngExpression = position
    if (viewportSize.x > 430) {
      const sidebarWidth = Math.min(400, viewportSize.x)
      const visibleWidth = viewportSize.x - sidebarWidth
      if (visibleWidth > 60) {
        const shiftX = viewportSize.x / 2 - visibleWidth / 2
        const shiftedPoint = map.project(position, targetZoom).add(L.point(shiftX, 0))
        targetCenter = map.unproject(shiftedPoint, targetZoom)
      }
    }

    if (prefersReducedMotion()) {
      map.setView(targetCenter, targetZoom, { animate: false })
    } else {
      map.flyTo(targetCenter, targetZoom, {
        animate: true,
        duration: 0.9,
        easeLinearity: 0.25,
      })
    }

    // Панель открывается сразу после запуска перелёта; bounds уже загружены.
    onFocusComplete(requestId)
  }, [map, bounds, position, requestId, onFocusComplete])

  return null
}

/** Клик по карте: в обычном режиме закрывает панель, в режиме добавления даёт координаты. */
function MapClickHandler({
  onClick,
}: {
  onClick: (event: L.LeafletMouseEvent) => void
}): null {
  useMapEvents({ click: onClick })
  return null
}

/**
 * MapContainer запоминает className только при монтировании, поэтому классы
 * Режима Мастера и режима добавления переключаем на контейнере Leaflet вручную.
 */
function MapModeClassController({
  dmMode,
  addModeActive,
}: {
  dmMode: boolean
  addModeActive: boolean
}): null {
  const map = useMap()
  useEffect(() => {
    const container = map.getContainer()
    container.classList.toggle('dnd-map--dm', dmMode)
    container.classList.toggle('dnd-map--add-mode', dmMode && addModeActive)
  }, [map, dmMode, addModeActive])
  return null
}

// ---------------------------------------------------------------------------
// Неизменяемая часть Leaflet-карты: монтируется один раз на весь кампейн.
// ---------------------------------------------------------------------------

function MapViewport({
  currentMap,
  image,
  showMarkers,
  mapsById,
  disabledCategories,
  focusRequest,
  dmMode,
  addModeActive,
  onNavigate,
  onSelectMarker,
  onMapClick,
  onAddMarkerAt,
  onMarkerMove,
  onFocusComplete,
}: MapViewportProps): ReactElement {
  const bounds = useMemo(
    () => L.latLngBounds([0, 0], [image.height, image.width]),
    [image.height, image.width],
  )

  const markerViews = useMemo<MarkerView[]>(() => {
    return currentMap.markers
      .filter(
        (marker) =>
          (dmMode || !marker.hidden) && !disabledCategories.has(marker.category),
      )
      .flatMap((marker): MarkerView[] => {
        const position = markerPosition(marker, currentMap, image)
        const key = marker.id

        if (marker.type === 'portal') {
          const target = marker.targetMapId ? mapsById.get(marker.targetMapId) : undefined
          // Валидатор запрещает self-target; дополнительная проверка защищает
          // от петли, если данные когда-нибудь придут в обход валидатора.
          if (target && target.id !== currentMap.id) {
            return [
              {
                key,
                kind: 'portal',
                marker,
                position,
                targetMapId: target.id,
              },
            ]
          }
          return [{ key, kind: 'sealed-portal', marker, position }]
        }

        return [{ key, kind: 'poi', marker, position }]
      })
  }, [currentMap, image, mapsById, disabledCategories, dmMode])

  const hasPendingFocusForMap = Boolean(
    focusRequest && focusRequest.mapId === currentMap.id,
  )
  // Цель фокуса ищем среди всех видимых меток карты, а не только среди
  // отфильтрованных: категория из результата поиска включается в том же
  // обработчике, но фокус не должен зависеть от порядка обновления состояния.
  const focusMarker =
    showMarkers && hasPendingFocusForMap && focusRequest
      ? currentMap.markers.find(
          (marker) =>
            marker.id === focusRequest.markerId && (dmMode || !marker.hidden),
        )
      : undefined
  const focusPosition = focusMarker
    ? markerPosition(focusMarker, currentMap, image)
    : null
  const focusRequestId =
    showMarkers && hasPendingFocusForMap ? (focusRequest?.requestId ?? null) : null

  // Таймер одиночного клика по порталу: отменяется при двойном клике,
  // смене карты и размонтировании, чтобы не открыть панель на старой карте.
  const portalClickTimerRef = useRef<number | null>(null)
  const clearPortalClickTimer = useCallback((): void => {
    if (portalClickTimerRef.current !== null) {
      window.clearTimeout(portalClickTimerRef.current)
      portalClickTimerRef.current = null
    }
  }, [])

  // Подавление ложного click сразу после dragend: Leaflet может прислать click
  // после отпускания перетащенного маркера — не открываем панель/портал в этом случае.
  const suppressedClickMarkerRef = useRef<string | null>(null)
  const suppressClickTimerRef = useRef<number | null>(null)
  const clearSuppressClickTimer = useCallback((): void => {
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current)
      suppressClickTimerRef.current = null
    }
  }, [])
  const suppressNextClick = useCallback((markerId: string): void => {
    suppressedClickMarkerRef.current = markerId
    clearSuppressClickTimer()
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressedClickMarkerRef.current = null
      suppressClickTimerRef.current = null
    }, 350)
  }, [clearSuppressClickTimer])

  useEffect(() => {
    return () => {
      clearPortalClickTimer()
      clearSuppressClickTimer()
      suppressedClickMarkerRef.current = null
    }
  }, [clearPortalClickTimer, clearSuppressClickTimer, currentMap.id, image.mapId])

  const handleMapClick = useCallback(
    (event: L.LeafletMouseEvent): void => {
      if (dmMode && addModeActive) {
        const coords = markerCoordsFromLatLng(
          event.latlng.lng,
          event.latlng.lat,
          currentMap,
          image.width,
          image.height,
        )
        onAddMarkerAt(coords)
        return
      }
      onMapClick()
    },
    [dmMode, addModeActive, currentMap, image.width, image.height, onAddMarkerAt, onMapClick],
  )

  const imageKey = `${image.mapId}:${image.url}`

  return (
    <MapContainer
      crs={L.CRS.Simple}
      center={[image.height / 2, image.width / 2]}
      zoom={0}
      minZoom={-6}
      maxZoom={4}
      zoomSnap={0.125}
      zoomDelta={0.5}
      zoomControl={false}
      doubleClickZoom={false}
      maxBoundsViscosity={0.85}
      className="dnd-map h-full w-full"
      style={{ width: '100%', height: '100%' }}
    >
      <MapController
        bounds={bounds}
        imageKey={imageKey}
        preferInstantFit={hasPendingFocusForMap}
      />
      <MapClickHandler onClick={handleMapClick} />
      <MapModeClassController dmMode={dmMode} addModeActive={addModeActive} />
      <MapFocusController
        bounds={bounds}
        position={focusPosition}
        requestId={focusRequestId}
        onFocusComplete={onFocusComplete}
      />
      <ZoomControl position="bottomright" />

      <ImageOverlay
        key={imageKey}
        url={image.url}
        bounds={bounds}
        opacity={1}
        interactive={false}
        alt={`Карта «${image.mapName}»`}
        className="dnd-map-image"
        zIndex={10}
      />

      {showMarkers &&
        markerViews.map((view) => {
          const dmHidden = dmMode && view.marker.hidden
          const label = markerAccessibleLabel(view.kind, view.marker, dmHidden)
          const isPortal = view.kind === 'portal'
          const targetMapId = view.kind === 'portal' ? view.targetMapId : null
          const icon: DivIcon = getMarkerDivIcon(
            view.marker.category,
            view.kind,
            dmHidden,
          )

          const eventHandlers = {
            add: (event: L.LeafletEvent): void => {
              const element = (event.target as L.Marker).getElement()
              if (element) element.setAttribute('aria-label', label)
            },
            click: (): void => {
              if (suppressedClickMarkerRef.current === view.marker.id) {
                suppressedClickMarkerRef.current = null
                clearSuppressClickTimer()
                return
              }
              if (isPortal) {
                // Одиночный клик открывает панель с задержкой: если в течение
                // PORTAL_CLICK_DELAY_MS придёт dblclick, таймер отменится.
                clearPortalClickTimer()
                portalClickTimerRef.current = window.setTimeout(() => {
                  portalClickTimerRef.current = null
                  onSelectMarker(view.marker.id)
                }, PORTAL_CLICK_DELAY_MS)
              } else {
                onSelectMarker(view.marker.id)
              }
            },
            ...(dmMode
              ? {
                  dragstart: (): void => {
                    clearPortalClickTimer()
                  },
                  dragend: (event: L.LeafletEvent): void => {
                    clearPortalClickTimer()
                    const dragged = event.target as L.Marker
                    const latlng = dragged.getLatLng()
                    const coords = markerCoordsFromLatLng(
                      latlng.lng,
                      latlng.lat,
                      currentMap,
                      image.width,
                      image.height,
                    )
                    suppressNextClick(view.marker.id)
                    onMarkerMove(view.marker.id, coords)
                  },
                }
              : {}),
            ...(isPortal && targetMapId
              ? {
                  dblclick: (event: L.LeafletEvent): void => {
                    clearPortalClickTimer()
                    const originalEvent = (event as L.LeafletMouseEvent).originalEvent
                    if (originalEvent) {
                      originalEvent.preventDefault()
                      originalEvent.stopPropagation()
                    }
                    onNavigate(targetMapId)
                  },
                }
              : {}),
          }

          return (
            <Marker
              // При смене названия/категории/видимости метка перемонтируется,
              // чтобы aria-label и тултип Leaflet гарантированно обновились.
              key={`${view.key}:${label}`}
              position={view.position}
              icon={icon}
              draggable={dmMode}
              keyboard
              bubblingMouseEvents={false}
              riseOnHover
              zIndexOffset={isPortal ? 200 : 0}
              eventHandlers={eventHandlers}
            >
              <Tooltip
                direction="top"
                offset={[0, -4]}
                opacity={0.98}
                className="dnd-tooltip"
              >
                <span className="dnd-tooltip__name">{view.marker.name}</span>
                {dmHidden && (
                  <span className="dnd-tooltip__hint dnd-tooltip__hint--dm">
                    {UI_TEXT.dmHiddenBadge}
                  </span>
                )}
                {view.kind === 'portal' && (
                  <span className="dnd-tooltip__hint">{UI_TEXT.tooltipDoubleClick}</span>
                )}
                {view.kind === 'sealed-portal' && (
                  <span className="dnd-tooltip__hint dnd-tooltip__hint--muted">
                    {UI_TEXT.portalPending}
                  </span>
                )}
              </Tooltip>
            </Marker>
          )
        })}
    </MapContainer>
  )
}

// ---------------------------------------------------------------------------
// Загрузка изображения карты и состояния loading / error / empty.
// ---------------------------------------------------------------------------

export function MapCanvas({
  campaign,
  map,
  focusRequest,
  disabledCategories,
  dmMode,
  addModeActive,
  onNavigate,
  onSelectMarker,
  onMapClick,
  onAddMarkerAt,
  onMarkerMove,
  onFocusComplete,
  onResetFilters,
}: MapCanvasProps): ReactElement {
  const imageUrl = campaignMapImageUrl(campaign.id, map.image)
  const [loadedImage, setLoadedImage] = useState<LoadedImage | null>(null)
  const [imageStatus, setImageStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [imageError, setImageError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const mapsById = useMemo(
    () => new Map(campaign.maps.map((item) => [item.id, item] as const)),
    [campaign.maps],
  )

  useEffect(() => {
    let cancelled = false
    setImageStatus('loading')
    setImageError(null)

    // naturalWidth/naturalHeight у SVG-заглушек берутся из атрибутов width/height
    // корневого <svg>; если их нет — из viewBox. Размеры определяем всегда по факту.
    const image = new Image()
    image.decoding = 'async'

    image.onload = () => {
      if (cancelled) return
      const width = image.naturalWidth
      const height = image.naturalHeight
      if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0
      ) {
        setImageStatus('error')
        setImageError(`Браузер не смог определить размеры файла «${map.image}».`)
        return
      }
      setLoadedImage({
        mapId: map.id,
        mapName: map.name,
        url: imageUrl,
        width,
        height,
      })
      setImageStatus('ready')
    }

    image.onerror = () => {
      if (cancelled) return
      setImageStatus('error')
      setImageError(`Не удалось загрузить файл «${map.image}».`)
    }

    image.src = imageUrl

    return () => {
      cancelled = true
      image.onload = null
      image.onerror = null
    }
  }, [map.id, map.name, map.image, imageUrl, attempt])

  // Готовым считаем только результат для текущей карты: при быстром переходе
  // onload от предыдущей карты не должен включить метки новой карты.
  const readyForCurrentMap = imageStatus === 'ready' && loadedImage?.mapId === map.id
  const visibleMarkersOnMap = map.markers.filter(
    (marker) => dmMode || !marker.hidden,
  )
  const shownMarkersOnMap = visibleMarkersOnMap.filter(
    (marker) => !disabledCategories.has(marker.category),
  )
  const filteredOutAll =
    readyForCurrentMap && visibleMarkersOnMap.length > 0 && shownMarkersOnMap.length === 0

  const handleRetry = (): void => {
    setAttempt((value) => value + 1)
  }

  if (imageStatus === 'error') {
    return (
      <section
        className="app-map-surface absolute inset-0 flex items-center justify-center overflow-hidden p-5"
        aria-busy={false}
      >
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl border border-[#8e4a3d]/60 bg-[#22160f]/95 p-6 text-center shadow-2xl backdrop-blur-sm sm:p-8"
        >
          <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-[#a8553f]/50 bg-[#3a1c14]/80 text-[#f0a584]">
            <AlertTriangle aria-hidden="true" className="size-7" />
          </span>
          <p className="mt-4 text-[11px] font-semibold tracking-[0.2em] text-[#c79563] uppercase">
            {map.name}
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold text-[#f7ead2]">
            {UI_TEXT.imageErrorTitle}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#d8c3a3]">
            {UI_TEXT.imageErrorHint}
          </p>
          {imageError && (
            <p className="mt-1 text-xs break-words text-[#a98f70]">{imageError}</p>
          )}
          <button
            type="button"
            onClick={handleRetry}
            className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#d9b36e]/60 bg-[#d9b36e] px-4 py-2.5 text-sm font-semibold text-[#2a1a0d] transition-colors hover:bg-[#f0cd8a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7dba2]"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            {UI_TEXT.retry}
          </button>
        </div>
      </section>
    )
  }

  return (
    <section
      className="app-map-surface absolute inset-0 overflow-hidden"
      aria-busy={imageStatus === 'loading'}
    >
      {loadedImage && (
        <MapViewport
          currentMap={map}
          image={loadedImage}
          showMarkers={readyForCurrentMap}
          mapsById={mapsById}
          disabledCategories={disabledCategories}
          focusRequest={focusRequest}
          dmMode={dmMode}
          addModeActive={addModeActive}
          onNavigate={onNavigate}
          onSelectMarker={onSelectMarker}
          onMapClick={onMapClick}
          onAddMarkerAt={onAddMarkerAt}
          onMarkerMove={onMarkerMove}
          onFocusComplete={onFocusComplete}
        />
      )}

      {imageStatus === 'loading' && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-[1100] flex items-center justify-center bg-[#120d09]/72 p-5 backdrop-blur-[2px]"
        >
          <div className="flex items-center gap-3 rounded-xl border border-[#8d7050]/60 bg-[#22170f]/95 px-5 py-4 text-sm text-[#f2e1c2] shadow-2xl">
            <LoaderCircle
              aria-hidden="true"
              className="size-5 animate-spin text-[#dfb877]"
            />
            <span className="font-medium">{UI_TEXT.imageLoading}</span>
          </div>
        </div>
      )}

      {readyForCurrentMap && visibleMarkersOnMap.length === 0 && (
        <div className="pointer-events-none absolute top-5 left-1/2 z-[1020] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#8a6d4a]/70 bg-[#21170f]/95 px-4 py-2 text-sm whitespace-nowrap text-[#f1dfbf] shadow-xl">
          <MapPinOff aria-hidden="true" className="size-4 text-[#d9b36e]" />
          <span>{UI_TEXT.emptyMap}</span>
        </div>
      )}

      {filteredOutAll && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-x-3 top-1/2 z-[1020] flex -translate-y-1/2 justify-center"
        >
          <div className="pointer-events-auto w-full max-w-sm rounded-2xl border border-[#8f6f47]/55 bg-[#1d150f]/95 p-6 text-center shadow-2xl backdrop-blur-md">
            <span className="mx-auto flex size-12 items-center justify-center rounded-full border border-[#8f6f47]/40 bg-[#17110c]/70 text-[#d9b36e]">
              <SearchX aria-hidden="true" className="size-5" />
            </span>
            <p className="mt-3 font-display text-[26px] leading-tight font-semibold text-[#f7e8cd]">
              {UI_TEXT.filteredEmptyTitle}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#b29c7f]">
              {UI_TEXT.filteredEmptyHint}
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#e3bd72]/55 bg-[#e3bd72] px-4 py-2 text-sm font-semibold text-[#23160a] transition-colors hover:bg-[#f0cf90] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7dba2]"
            >
              <RotateCcw aria-hidden="true" className="size-4" />
              {UI_TEXT.showAllMarkers}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
