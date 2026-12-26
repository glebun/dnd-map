import type { CampaignMap, MapMarker, MarkerCategory } from '../types/campaign'
import { buildBreadcrumbTrail } from './mapHierarchy'

export type SearchScope = 'map' | 'world'

export interface MarkerSearchResult {
  mapId: string
  mapName: string
  /** Путь по хлебным крошкам, например «Этерния › Снежные Терры». */
  mapPath: string
  marker: MapMarker
}

export const MAX_SEARCH_RESULTS = 24

/** Регистронезависимая нормализация для русского и латиницы; «ё» приравнивается к «е». */
export function normalizeSearchText(value: string): string {
  return value.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim()
}

/**
 * Ищет по name и shortDesc видимой метки. Запрос разбивается на слова:
 * каждое слово должно встретиться в названии или кратком описании.
 */
export function matchesMarkerQuery(marker: MapMarker, query: string): boolean {
  const normalizedQuery = normalizeSearchText(query)
  if (normalizedQuery.length === 0) return false

  const haystack = `${normalizeSearchText(marker.name)} ${normalizeSearchText(marker.shortDesc)}`
  return normalizedQuery.split(' ').every((token) => haystack.includes(token))
}

/** Количество меток по категориям; по умолчанию только видимые игрокам (!hidden). */
export function countVisibleMarkersByCategory(
  markers: readonly MapMarker[],
  includeHidden = false,
): Record<MarkerCategory, number> {
  const counts: Record<MarkerCategory, number> = {
    region: 0,
    city: 0,
    tavern: 0,
    shop: 0,
    dungeon: 0,
    poi: 0,
    npc: 0,
  }
  for (const marker of markers) {
    if (!includeHidden && marker.hidden) continue
    counts[marker.category] += 1
  }
  return counts
}

function relevance(marker: MapMarker, normalizedQuery: string): number {
  const name = normalizeSearchText(marker.name)
  if (name === normalizedQuery) return 0
  if (name.startsWith(normalizedQuery)) return 1
  if (name.includes(normalizedQuery)) return 2
  return 3
}

/**
 * Поиск по видимым меткам текущей карты или всего дерева карт.
 * Результаты сортируются по релевантности названию, затем по порядку карт;
 * для глобального поиска карточки текущей карты идут раньше остальных при равной релевантности.
 */
export function searchVisibleMarkers(
  maps: readonly CampaignMap[],
  currentMapId: string,
  query: string,
  scope: SearchScope,
  includeHidden = false,
): MarkerSearchResult[] {
  const normalizedQuery = normalizeSearchText(query)
  if (normalizedQuery.length === 0) return []

  const scopeMaps = scope === 'map' ? maps.filter((map) => map.id === currentMapId) : maps
  const pathByMap = new Map<string, string>()

  const scored: Array<{ result: MarkerSearchResult; score: number; currentMapRank: number; mapIndex: number; markerIndex: number }> = []

  scopeMaps.forEach((map, mapIndex) => {
    let mapPath = pathByMap.get(map.id)
    if (mapPath === undefined) {
      mapPath = buildBreadcrumbTrail(maps, map.id)
        .map((item) => item.name)
        .join(' › ')
      pathByMap.set(map.id, mapPath)
    }

    map.markers.forEach((marker, markerIndex) => {
      if ((!includeHidden && marker.hidden) || !matchesMarkerQuery(marker, normalizedQuery)) return
      scored.push({
        result: { mapId: map.id, mapName: map.name, mapPath, marker },
        score: relevance(marker, normalizedQuery),
        currentMapRank: map.id === currentMapId ? 0 : 1,
        mapIndex,
        markerIndex,
      })
    })
  })

  scored.sort(
    (a, b) =>
      a.score - b.score ||
      a.currentMapRank - b.currentMapRank ||
      a.mapIndex - b.mapIndex ||
      a.markerIndex - b.markerIndex,
  )

  return scored.map((entry) => entry.result)
}

/** Подставляет значение в текстовый шаблон вида «Найдено: {count}». */
export function formatCountTemplate(template: string, count: number): string {
  return template.replace('{count}', String(count))
}

/** Подставляет название карты в текстовый шаблон вида «Только карта «{map}»». */
export function formatMapTemplate(template: string, mapName: string): string {
  return template.replace('{map}', mapName)
}
