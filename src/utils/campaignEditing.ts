import { UI_TEXT } from '../content/uiText'
import type { Campaign, CampaignMap, MapMarker, MarkerCoords } from '../types/campaign'
import type { MarkerFormData, MarkerFormErrors, MarkerFormValues } from '../types/dm'
import { isExternalImageUrl } from './campaignUrls'

const LOCAL_IMAGE_FORBIDDEN_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** Все ID меток кампании (для генерации уникального slug). */
export function collectMarkerIds(campaign: Campaign): Set<string> {
  const ids = new Set<string>()
  for (const map of campaign.maps) {
    for (const marker of map.markers) ids.add(marker.id)
  }
  return ids
}

/** Генерирует уникальный slug-ID метки вида `marker_<uuid>` (или резервный вариант). */
export function createMarkerId(campaign: Campaign): string {
  const existing = collectMarkerIds(campaign)
  let id = ''
  do {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      id = `marker_${crypto.randomUUID().toLowerCase()}`
    } else {
      id = `marker_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
    }
  } while (existing.has(id))
  return id
}

/** Иммутабельно обновляет метки одной карты; возвращает исходную кампанию, если изменений нет. */
function updateCampaignMap(
  campaign: Campaign,
  mapId: string,
  updateMarkers: (markers: MapMarker[]) => MapMarker[],
): Campaign {
  let changed = false
  const maps = campaign.maps.map((map) => {
    if (map.id !== mapId) return map
    const nextMarkers = updateMarkers(map.markers)
    if (nextMarkers === map.markers) return map
    changed = true
    return { ...map, markers: nextMarkers }
  })
  return changed ? { ...campaign, maps } : campaign
}

export function buildMarkerFromForm(id: string, data: MarkerFormData): MapMarker {
  const marker: MapMarker = {
    id,
    name: data.name,
    category: data.category,
    coords: data.coords,
    type: data.type,
    shortDesc: data.shortDesc,
    fullDesc: data.fullDesc,
    dmNotes: data.dmNotes,
    hidden: data.hidden,
  }
  if (data.type === 'portal' && data.targetMapId) {
    marker.targetMapId = data.targetMapId
  }
  if (data.image) marker.image = data.image
  return marker
}

export function addMarker(campaign: Campaign, mapId: string, marker: MapMarker): Campaign {
  return updateCampaignMap(campaign, mapId, (markers) => [...markers, marker])
}

/**
 * Обновляет поля метки, сохраняя её id; targetMapId сбрасывается для poi,
 * image берётся из формы (отсутствует, если картинку убрали).
 */
export function updateMarker(
  campaign: Campaign,
  mapId: string,
  markerId: string,
  data: MarkerFormData,
): Campaign {
  return updateCampaignMap(campaign, mapId, (markers) => {
    let found = false
    const next = markers.map((marker) => {
      if (marker.id !== markerId) return marker
      found = true
      const updated: MapMarker = {
        ...marker,
        name: data.name,
        category: data.category,
        coords: data.coords,
        type: data.type,
        shortDesc: data.shortDesc,
        fullDesc: data.fullDesc,
        dmNotes: data.dmNotes,
        hidden: data.hidden,
      }
      if (data.type === 'portal' && data.targetMapId) {
        updated.targetMapId = data.targetMapId
      } else {
        delete updated.targetMapId
      }
      if (data.image) {
        updated.image = data.image
      } else {
        delete updated.image
      }
      return updated
    })
    return found ? next : markers
  })
}

export function deleteMarker(campaign: Campaign, mapId: string, markerId: string): Campaign {
  return updateCampaignMap(campaign, mapId, (markers) => {
    if (!markers.some((marker) => marker.id === markerId)) return markers
    return markers.filter((marker) => marker.id !== markerId)
  })
}

export function clampMarkerCoords(
  coords: MarkerCoords,
  map: Pick<CampaignMap, 'width' | 'height'>,
): MarkerCoords {
  const [y, x] = coords
  return [
    clamp(Math.round(y), 0, Math.round(map.height)),
    clamp(Math.round(x), 0, Math.round(map.width)),
  ]
}

export function moveMarker(
  campaign: Campaign,
  mapId: string,
  markerId: string,
  coords: MarkerCoords,
): Campaign {
  const map = campaign.maps.find((item) => item.id === mapId)
  if (!map) return campaign
  const clamped = clampMarkerCoords(coords, map)
  return updateCampaignMap(campaign, mapId, (markers) => {
    let changed = false
    const next = markers.map((marker) => {
      if (marker.id !== markerId) return marker
      if (marker.coords[0] === clamped[0] && marker.coords[1] === clamped[1]) return marker
      changed = true
      return { ...marker, coords: clamped }
    })
    return changed ? next : markers
  })
}

/**
 * Обратный перевод LatLng Leaflet (lat растёт вверх) в [y, x] конфигурации карты.
 * Учитывает разницу между naturalWidth/Height изображения и width/height карты,
 * округляет до целых и ограничивает границами изображения.
 */
export function markerCoordsFromLatLng(
  lng: number,
  lat: number,
  map: Pick<CampaignMap, 'width' | 'height'>,
  naturalWidth: number,
  naturalHeight: number,
): MarkerCoords {
  const scaleX = map.width > 0 ? naturalWidth / map.width : 1
  const scaleY = map.height > 0 ? naturalHeight / map.height : 1
  const x = scaleX > 0 ? lng / scaleX : 0
  const y = scaleY > 0 ? (naturalHeight - lat) / scaleY : 0
  return clampMarkerCoords([y, x], map)
}

/**
 * Проверяет значение image из формы: пустое допустимо (картинки нет),
 * внешний URL — только http(s), локальный путь — безопасный относительный POSIX-путь.
 */
function validateMarkerImageValue(rawValue: string): { value?: string; error?: string } {
  const trimmed = rawValue.trim()
  if (trimmed.length === 0) return {}

  if (/^https?:\/\//i.test(trimmed)) {
    return isExternalImageUrl(trimmed)
      ? { value: trimmed }
      : { error: UI_TEXT.errorImage }
  }

  if (
    LOCAL_IMAGE_FORBIDDEN_SCHEME.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\')
  ) {
    return { error: UI_TEXT.errorImage }
  }

  const segments = trimmed.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return { error: UI_TEXT.errorImage }
  }

  return { value: trimmed }
}

/**
 * Проверяет и нормализует форму метки. Возвращает data только при отсутствии ошибок.
 * Портал без targetMapId допустим (запечатанное направление); для poi targetMapId запрещён.
 */
export function validateMarkerForm(
  values: MarkerFormValues,
  campaign: Campaign,
  currentMap: CampaignMap,
): { data: MarkerFormData | null; errors: MarkerFormErrors } {
  const errors: MarkerFormErrors = {}

  const name = values.name.trim()
  const shortDesc = values.shortDesc.trim()
  const fullDesc = values.fullDesc.trim()
  if (!name) errors.name = UI_TEXT.errorName
  if (!shortDesc) errors.shortDesc = UI_TEXT.errorShortDesc
  if (!fullDesc) errors.fullDesc = UI_TEXT.errorFullDesc

  const yText = values.y.trim()
  const xText = values.x.trim()
  const y = Number(yText)
  const x = Number(xText)
  if (
    yText.length === 0 ||
    xText.length === 0 ||
    !Number.isFinite(y) ||
    !Number.isFinite(x) ||
    y < 0 ||
    y > currentMap.height ||
    x < 0 ||
    x > currentMap.width
  ) {
    errors.coords = UI_TEXT.errorCoords
      .replace('{height}', String(currentMap.height))
      .replace('{width}', String(currentMap.width))
  }

  let targetMapId: string | undefined
  if (values.type === 'portal' && values.targetMapId) {
    const target = campaign.maps.find((map) => map.id === values.targetMapId)
    if (!target || target.id === currentMap.id) {
      errors.targetMapId = UI_TEXT.errorTarget
    } else {
      targetMapId = target.id
    }
  }

  const imageResult = validateMarkerImageValue(values.image)
  if (imageResult.error) errors.image = imageResult.error

  if (Object.keys(errors).length > 0) return { data: null, errors }

  return {
    data: {
      name,
      category: values.category,
      type: values.type,
      ...(values.type === 'portal' && targetMapId ? { targetMapId } : {}),
      ...(imageResult.value ? { image: imageResult.value } : {}),
      shortDesc,
      fullDesc,
      dmNotes: values.dmNotes.trim(),
      hidden: values.hidden,
      coords: [Math.round(y), Math.round(x)],
    },
    errors,
  }
}
