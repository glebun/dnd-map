import type { Campaign, CampaignMap, MapLevel } from '../types/campaign'
import type {
  FlatCampaignMapNode,
  MapUpdatePatch,
} from '../types/localStudio'

/** Тот же slug-паттерн, что в scripts/validate-campaigns.mjs и dev-плагине. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:[_-][a-z0-9]+)*$/

export const MAP_LEVEL_RANK: Record<CampaignMap['level'], number> = {
  world: 0,
  region: 1,
  city: 2,
  dungeon: 3,
}

const TRANSLIT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  і: 'i',
  ї: 'yi',
  є: 'ye',
  ґ: 'g',
}

export function isValidSlug(value: string): boolean {
  return SLUG_PATTERN.test(value)
}

/**
 * Транслитерирует название в slug из строчных латинских букв, цифр и дефисов.
 * Возвращает пустую строку, если в названии нет пригодных символов.
 */
export function slugifyName(value: string): string {
  const transliterated = Array.from(value.trim().toLowerCase())
    .map((character) => TRANSLIT[character] ?? character)
    .join('')
  return transliterated
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/[-_]+$/g, '')
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** Пропорционально пересчитывает [y, x] метки при смене размеров карты. */
export function rescaleMarkerCoords(
  coords: readonly [y: number, x: number],
  oldWidth: number,
  oldHeight: number,
  newWidth: number,
  newHeight: number,
): readonly [y: number, x: number] {
  const [y, x] = coords
  if (oldWidth <= 0 || oldHeight <= 0) {
    return [clamp(Math.round(y), 0, newHeight), clamp(Math.round(x), 0, newWidth)]
  }
  const scaleX = newWidth / oldWidth
  const scaleY = newHeight / oldHeight
  return [
    clamp(Math.round(y * scaleY), 0, newHeight),
    clamp(Math.round(x * scaleX), 0, newWidth),
  ]
}

/** Редактируемые уровни некорневой карты (world бывает только у корня). */
export const EDITABLE_MAP_LEVELS: readonly MapLevel[] = ['region', 'city', 'dungeon']

export type MapHierarchyErrorCode =
  | 'map-not-found'
  | 'root-immutable'
  | 'non-root-world'
  | 'parent-required'
  | 'parent-missing'
  | 'parent-self'
  | 'parent-cycle'
  | 'parent-too-deep'
  | 'level-too-deep-for-children'

export interface MapDeletionImpact {
  mapId: string
  canDelete: boolean
  descendantCount: number
  affectedPortalCount: number
  subtreeIds: ReadonlySet<string>
}

export interface DeleteCampaignMapsResult {
  campaign: Campaign
  removedMapIds: string[]
  clearedPortalCount: number
}

/**
 * Возвращает ID карты и всех её потомков по parentId.
 * Защищено от циклов; сама карта входит в множество.
 */
export function collectMapSubtreeIds(
  maps: readonly CampaignMap[],
  rootId: string,
): Set<string> {
  const childrenByParent = new Map<string, CampaignMap[]>()
  for (const map of maps) {
    if (map.parentId === null) continue
    const list = childrenByParent.get(map.parentId)
    if (list) list.push(map)
    else childrenByParent.set(map.parentId, [map])
  }

  const subtree = new Set<string>()
  const queue: string[] = [rootId]
  while (queue.length > 0) {
    const currentId = queue.pop()
    if (currentId === undefined || subtree.has(currentId)) continue
    subtree.add(currentId)
    for (const child of childrenByParent.get(currentId) ?? []) {
      if (!subtree.has(child.id)) queue.push(child.id)
    }
  }
  return subtree
}

/**
 * Родители, доступные для карты на заданном уровне:
 * исключаются сама карта и все её потомки (защита от циклов),
 * а также карты, уровень которых глубже целевого уровня.
 */
export function getAvailableMapParents(
  maps: readonly CampaignMap[],
  mapId: string | null,
  level: MapLevel,
): CampaignMap[] {
  const excluded = mapId !== null ? collectMapSubtreeIds(maps, mapId) : new Set<string>()
  const targetRank = MAP_LEVEL_RANK[level]
  return maps.filter(
    (map) => !excluded.has(map.id) && MAP_LEVEL_RANK[map.level] <= targetRank,
  )
}

/**
 * Уровни, доступные некорневой карте: region | city | dungeon,
 * причём уровень карты не может стать глубже уровня её существующих дочерних карт.
 */
export function getAvailableMapLevels(
  maps: readonly CampaignMap[],
  mapId: string,
): MapLevel[] {
  const map = maps.find((item) => item.id === mapId)
  if (!map) return []
  if (map.parentId === null) return [map.level]

  const childRanks = maps
    .filter((item) => item.parentId === mapId)
    .map((item) => MAP_LEVEL_RANK[item.level])
  const maxRank =
    childRanks.length > 0 ? Math.min(...childRanks) : MAP_LEVEL_RANK.dungeon
  return EDITABLE_MAP_LEVELS.filter((level) => MAP_LEVEL_RANK[level] <= maxRank)
}

/**
 * Проверяет смену level/parentId карты по правилам валидатора:
 * корень неизменяем; у некорневой карты есть родитель; нет циклов;
 * уровень родителя не глубже уровня карты; карта не глубже своих детей.
 */
export function validateMapHierarchyChange(
  campaign: Campaign,
  mapId: string,
  next: { level: MapLevel; parentId: string | null },
): MapHierarchyErrorCode | null {
  const map = campaign.maps.find((item) => item.id === mapId)
  if (!map) return 'map-not-found'

  if (map.parentId === null) {
    if (next.level !== 'world' || next.parentId !== null) return 'root-immutable'
    return null
  }

  if (next.level === 'world') return 'non-root-world'
  if (next.parentId === null || next.parentId.trim().length === 0) return 'parent-required'

  const parent = campaign.maps.find((item) => item.id === next.parentId)
  if (!parent) return 'parent-missing'
  if (parent.id === mapId) return 'parent-self'
  if (collectMapSubtreeIds(campaign.maps, mapId).has(parent.id)) return 'parent-cycle'
  if (MAP_LEVEL_RANK[parent.level] > MAP_LEVEL_RANK[next.level]) return 'parent-too-deep'

  const hasTooShallowChild = campaign.maps.some(
    (child) =>
      child.parentId === mapId &&
      MAP_LEVEL_RANK[child.level] < MAP_LEVEL_RANK[next.level],
  )
  if (hasTooShallowChild) return 'level-too-deep-for-children'

  return null
}

/** Оценивает последствия каскадного удаления карты (без изменения данных). */
export function getMapDeletionImpact(
  campaign: Campaign,
  mapId: string,
): MapDeletionImpact {
  const map = campaign.maps.find((item) => item.id === mapId)
  if (!map || map.parentId === null) {
    return {
      mapId,
      canDelete: false,
      descendantCount: 0,
      affectedPortalCount: 0,
      subtreeIds: new Set<string>(),
    }
  }

  const subtreeIds = collectMapSubtreeIds(campaign.maps, mapId)
  let affectedPortalCount = 0
  for (const item of campaign.maps) {
    if (subtreeIds.has(item.id)) continue
    for (const marker of item.markers) {
      if (
        marker.type === 'portal' &&
        marker.targetMapId !== undefined &&
        subtreeIds.has(marker.targetMapId)
      ) {
        affectedPortalCount += 1
      }
    }
  }

  return {
    mapId,
    canDelete: true,
    descendantCount: Math.max(0, subtreeIds.size - 1),
    affectedPortalCount,
    subtreeIds,
  }
}

/**
 * Иммутабельно удаляет некорневую карту и всё её поддерево.
 * У порталов на оставшихся картах, ведущих на удалённые карты, очищается targetMapId
 * (портал остаётся type: "portal" и становится запечатанным).
 */
export function deleteCampaignMaps(
  campaign: Campaign,
  mapId: string,
): DeleteCampaignMapsResult {
  const map = campaign.maps.find((item) => item.id === mapId)
  if (!map || map.parentId === null) {
    return { campaign, removedMapIds: [], clearedPortalCount: 0 }
  }

  const subtreeIds = collectMapSubtreeIds(campaign.maps, mapId)
  let clearedPortalCount = 0

  const maps = campaign.maps
    .filter((item) => !subtreeIds.has(item.id))
    .map((item) => {
      let markersChanged = false
      const markers = item.markers.map((marker) => {
        if (
          marker.type !== 'portal' ||
          marker.targetMapId === undefined ||
          !subtreeIds.has(marker.targetMapId)
        ) {
          return marker
        }
        markersChanged = true
        clearedPortalCount += 1
        const sealed = { ...marker }
        delete sealed.targetMapId
        return sealed
      })
      return markersChanged ? { ...item, markers } : item
    })

  return {
    campaign: { ...campaign, maps },
    removedMapIds: Array.from(subtreeIds),
    clearedPortalCount,
  }
}

/** Иммутабельно добавляет карту; при дубликате ID возвращает исходный кампейн. */
export function addCampaignMap(campaign: Campaign, map: CampaignMap): Campaign {
  if (campaign.maps.some((item) => item.id === map.id)) return campaign
  return { ...campaign, maps: [...campaign.maps, map] }
}

/**
 * Иммутабельно обновляет название/картинку/размеры/level/parentId карты.
 * Невалидную смену иерархии отклоняет (возвращает исходный кампейн).
 * Если размеры изменились, координаты меток масштабируются и ограничиваются новыми границами.
 */
export function updateCampaignMap(
  campaign: Campaign,
  mapId: string,
  patch: MapUpdatePatch,
): Campaign {
  const existingMap = campaign.maps.find((map) => map.id === mapId)
  if (!existingMap) return campaign

  const nextLevel = patch.level ?? existingMap.level
  const nextParentId =
    patch.parentId !== undefined ? patch.parentId : existingMap.parentId

  if (nextLevel !== existingMap.level || nextParentId !== existingMap.parentId) {
    const hierarchyError = validateMapHierarchyChange(campaign, mapId, {
      level: nextLevel,
      parentId: nextParentId,
    })
    if (hierarchyError !== null) return campaign
  }

  let changed = false
  const maps = campaign.maps.map((map) => {
    if (map.id !== mapId) return map
    const nextName = patch.name ?? map.name
    const nextImage = patch.image ?? map.image
    const nextWidth = patch.width ?? map.width
    const nextHeight = patch.height ?? map.height
    if (
      nextName === map.name &&
      nextImage === map.image &&
      nextWidth === map.width &&
      nextHeight === map.height &&
      nextLevel === map.level &&
      nextParentId === map.parentId
    ) {
      return map
    }
    changed = true
    const dimensionsChanged = nextWidth !== map.width || nextHeight !== map.height
    const markers = dimensionsChanged
      ? map.markers.map((marker) => ({
          ...marker,
          coords: rescaleMarkerCoords(
            marker.coords,
            map.width,
            map.height,
            nextWidth,
            nextHeight,
          ),
        }))
      : map.markers
    return {
      ...map,
      name: nextName,
      image: nextImage,
      width: nextWidth,
      height: nextHeight,
      level: nextLevel,
      parentId: nextParentId,
      markers,
    }
  })
  return changed ? { ...campaign, maps } : campaign
}

/** Разворачивает дерево карт (по parentId) в плоский список с глубиной вложения. */
export function flattenCampaignMaps(maps: readonly CampaignMap[]): FlatCampaignMapNode[] {
  const byId = new Map(maps.map((map) => [map.id, map]))
  const children = new Map<string | null, CampaignMap[]>()
  for (const map of maps) {
    const parentKey = map.parentId !== null && byId.has(map.parentId) ? map.parentId : null
    const list = children.get(parentKey)
    if (list) list.push(map)
    else children.set(parentKey, [map])
  }

  const result: FlatCampaignMapNode[] = []
  const visited = new Set<string>()

  function visit(map: CampaignMap, depth: number): void {
    if (visited.has(map.id)) return
    visited.add(map.id)
    result.push({ map, depth })
    for (const child of children.get(map.id) ?? []) visit(child, depth + 1)
  }

  for (const root of children.get(null) ?? []) visit(root, 0)
  // Подстраховка от циклов или осиротевших карт: показываем всё, что не попало в дерево.
  for (const map of maps) {
    if (!visited.has(map.id)) visit(map, 0)
  }
  return result
}
