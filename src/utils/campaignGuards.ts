import {
  MAP_LEVELS,
  MARKER_CATEGORIES,
  MARKER_TYPES,
  type Campaign,
  type CampaignIndex,
  type CampaignMap,
  type MapMarker,
} from '../types/campaign'

/**
 * Минимальные runtime-проверки JSON: защищают UI и черновики localStorage
 * от неожиданного формата, не заменяя полноценный scripts/validate-campaigns.mjs.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function includesValue<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
}

export function isCampaignIndex(value: unknown): value is CampaignIndex {
  if (!isRecord(value) || typeof value.defaultCampaignId !== 'string') return false
  if (!Array.isArray(value.campaigns)) return false
  return value.campaigns.every(
    (entry) =>
      isRecord(entry) &&
      typeof entry.id === 'string' &&
      typeof entry.name === 'string' &&
      typeof entry.description === 'string',
  )
}

export function isMapMarker(value: unknown): value is MapMarker {
  if (!isRecord(value)) return false
  const { coords } = value
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    includesValue(MARKER_CATEGORIES, value.category) &&
    Array.isArray(coords) &&
    coords.length === 2 &&
    coords.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate)) &&
    includesValue(MARKER_TYPES, value.type) &&
    (value.targetMapId === undefined || typeof value.targetMapId === 'string') &&
    typeof value.shortDesc === 'string' &&
    typeof value.fullDesc === 'string' &&
    typeof value.dmNotes === 'string' &&
    typeof value.hidden === 'boolean' &&
    (value.image === undefined ||
      (typeof value.image === 'string' && value.image.trim().length > 0))
  )
}

export function isCampaignMap(value: unknown): value is CampaignMap {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    includesValue(MAP_LEVELS, value.level) &&
    (value.parentId === null || typeof value.parentId === 'string') &&
    typeof value.image === 'string' &&
    typeof value.width === 'number' &&
    Number.isFinite(value.width) &&
    value.width > 0 &&
    typeof value.height === 'number' &&
    Number.isFinite(value.height) &&
    value.height > 0 &&
    Array.isArray(value.markers) &&
    value.markers.every(isMapMarker)
  )
}

export function isCampaign(value: unknown): value is Campaign {
  if (!isRecord(value)) return false
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.description !== 'string' ||
    typeof value.startMapId !== 'string' ||
    !Array.isArray(value.maps) ||
    value.maps.length === 0
  ) {
    return false
  }
  return (
    value.maps.every(isCampaignMap) &&
    value.maps.some((map) => isCampaignMap(map) && map.id === value.startMapId)
  )
}
