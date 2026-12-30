import { useMemo, useSyncExternalStore } from 'react'

export interface UrlLocation {
  /** Значение ?campaign=...; undefined, если параметр не задан (берётся defaultCampaignId). */
  campaignId: string | undefined
  /** Значение ?map=...; undefined, если параметр не задан (откроется startMapId). */
  mapId: string | undefined
}

export function parseUrlLocation(search: string): UrlLocation {
  const params = new URLSearchParams(search)
  const campaign = params.get('campaign')?.trim()
  const map = params.get('map')?.trim()
  return {
    campaignId: campaign ? campaign : undefined,
    mapId: map ? map : undefined,
  }
}

// ---------------------------------------------------------------------------
// Внешнее хранилище URL: единственный источник истины для активной карты.
// pushState/replaceState не порождают popstate, поэтому подписчиков уведомляем сами.
// ---------------------------------------------------------------------------

const urlListeners = new Set<() => void>()

function emitUrlChange(): void {
  for (const listener of Array.from(urlListeners)) listener()
}

function subscribeToUrl(listener: () => void): () => void {
  urlListeners.add(listener)
  window.addEventListener('popstate', listener)
  return () => {
    urlListeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

function getSearchSnapshot(): string {
  return window.location.search
}

function getServerSearchSnapshot(): string {
  return ''
}

export function useUrlLocation(): UrlLocation {
  const search = useSyncExternalStore(subscribeToUrl, getSearchSnapshot, getServerSearchSnapshot)
  return useMemo(() => parseUrlLocation(search), [search])
}

function currentRelativeUrl(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`
}

function changeUrl(
  mode: 'push' | 'replace',
  mutate: (params: URLSearchParams) => void,
): boolean {
  const url = new URL(window.location.href)
  mutate(url.searchParams)
  const next = `${url.pathname}${url.search}${url.hash}`
  if (next === currentRelativeUrl()) return false

  if (mode === 'push') {
    window.history.pushState(null, '', next)
  } else {
    window.history.replaceState(window.history.state, '', next)
  }
  emitUrlChange()
  return true
}

/** Запись нового шага истории: пользователь перешёл на другую карту. */
export function pushMapId(mapId: string): boolean {
  const currentMapId = new URLSearchParams(window.location.search).get('map')
  if (currentMapId === mapId) return false
  return changeUrl('push', (params) => params.set('map', mapId))
}

/**
 * Замена текущей записи без нового шага истории: нормализация URL
 * (нет ?map=, карта не найдена — открыта стартовая) и сброс к кампании по умолчанию.
 */
export function replaceMapId(mapId: string): boolean {
  return changeUrl('replace', (params) => params.set('map', mapId))
}

/**
 * Переключение кампейна: новая запись истории с ?campaign=<id> и без ?map=.
 * Корневая карта нового кампейна (startMapId) подставится в URL после загрузки
 * его campaign.json (CampaignExperience нормализует ?map= через replaceState).
 */
export function switchCampaign(campaignId: string): boolean {
  const trimmed = campaignId.trim()
  if (!trimmed) return false
  return changeUrl('push', (params) => {
    params.set('campaign', trimmed)
    params.delete('map')
  })
}

export function resetToDefaultCampaign(): boolean {
  return changeUrl('replace', (params) => {
    params.set('section', 'map')
    params.delete('campaign')
    params.delete('map')
  })
}
