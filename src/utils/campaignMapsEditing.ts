import type { Campaign, CampaignMap } from '../types/campaign'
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

/** Иммутабельно добавляет карту; при дубликате ID возвращает исходный кампейн. */
export function addCampaignMap(campaign: Campaign, map: CampaignMap): Campaign {
  if (campaign.maps.some((item) => item.id === map.id)) return campaign
  return { ...campaign, maps: [...campaign.maps, map] }
}

/**
 * Иммутабельно обновляет название/картинку/размеры карты.
 * Если размеры изменились, координаты меток масштабируются и ограничиваются новыми границами.
 */
export function updateCampaignMap(
  campaign: Campaign,
  mapId: string,
  patch: MapUpdatePatch,
): Campaign {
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
      nextHeight === map.height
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
