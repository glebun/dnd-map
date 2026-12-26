import type { CampaignMap } from '../types/campaign'

/**
 * Строит цепочку карт от корня к текущей, поднимаясь вверх по parentId.
 * Защищена от отсутствующих родителей, неизвестного ID и циклов.
 */
export function buildBreadcrumbTrail(
  maps: readonly CampaignMap[],
  currentMapId: string,
): CampaignMap[] {
  if (!currentMapId) return []

  const mapsById = new Map<string, CampaignMap>()
  for (const map of maps) {
    if (!mapsById.has(map.id)) mapsById.set(map.id, map)
  }

  const visited = new Set<string>()
  const trail: CampaignMap[] = []
  let currentId: string | null = currentMapId

  while (currentId !== null && !visited.has(currentId)) {
    visited.add(currentId)
    const map = mapsById.get(currentId)
    if (!map) break
    trail.unshift(map)
    currentId = map.parentId
  }

  return trail
}
