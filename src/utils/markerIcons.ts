import * as L from 'leaflet'
import { MARKER_CATEGORY_META } from '../content/markerCategories'
import type { MarkerCategory } from '../types/campaign'

export type MarkerIconKind = 'portal' | 'sealed-portal' | 'poi'

/**
 * Внутренняя разметка SVG иконок lucide-react (v1.96.0) для категорий.
 * Данные путей взяты из lucide-react/icons/* и вставлены статически, чтобы
 * не тянуть react-dom/server в клиентский бандл ради 8 маленьких иконок.
 * React-компоненты тех же иконок используются в панели, поиске и фильтрах
 * через MARKER_CATEGORY_META — иконки визуально идентичны.
 */
const LUCIDE_INNER_HTML: Record<MarkerCategory, string> = {
  region:
    '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  city:
    '<path d="M10 5V3"/><path d="M14 5V3"/><path d="M15 21v-3a3 3 0 0 0-6 0v3"/><path d="M18 3v8"/><path d="M18 5H6"/><path d="M22 11H2"/><path d="M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9"/><path d="M6 3v8"/>',
  tavern:
    '<path d="M17 11h1a3 3 0 0 1 0 6h-1"/><path d="M9 12v6"/><path d="M13 12v6"/><path d="M14 7.5c-1 0-1.44.5-3 .5s-2-.5-3-.5-1.72.5-2.5.5a2.5 2.5 0 0 1 0-5c.78 0 1.57.5 2.5.5S9.44 2 11 2s2 1.5 3 1.5 1.72-.5 2.5-.5a2.5 2.5 0 0 1 0 5c-.78 0-1.5-.5-2.5-.5"/><path d="M5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8"/>',
  shop:
    '<path d="M7 10H6a4 4 0 0 1-4-4 1 1 0 0 1 1-1h4"/><path d="M7 5a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1 7 7 0 0 1-7 7H8a1 1 0 0 1-1-1z"/><path d="M9 12v5"/><path d="M15 12v5"/><path d="M5 20a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3 1 1 0 0 1-1 1H6a1 1 0 0 1-1-1"/>',
  dungeon:
    '<path d="m12.5 17-.5-1-.5 1z"/><path d="M15 22a1 1 0 0 0 1-1v-1a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20v1a1 1 0 0 0 1 1z"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="12" r="1"/>',
  poi: '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/>',
  npc: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
}

/** Иконка lock из lucide-react для бейджа портала без цели. */
const LOCK_INNER_HTML =
  '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'

/** Иконка eye-off из lucide-react для скрытых меток в Режиме Мастера. */
const EYE_OFF_INNER_HTML =
  '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>'

function lucideSvg(innerHtml: string, size: number, strokeWidth: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${innerHtml}</svg>`
}

/**
 * Кэш HTML-строк и L.divIcon по ключу (категория + вид метки).
 * Иконки создаются один раз на модуль и переиспользуются всеми Marker-компонентами:
 * в рендере не создаются React-корни, DOM-узлы и новые divIcon — нет утечек и лишних ререндеров Leaflet.
 */
const innerHtmlCache = new Map<string, string>()
const divIconCache = new Map<string, L.DivIcon>()

function buildPinHtml(
  category: MarkerCategory,
  kind: MarkerIconKind,
  hidden: boolean,
): string {
  const isPortal = kind !== 'poi'
  const isSealed = kind === 'sealed-portal'
  const iconSvg = lucideSvg(LUCIDE_INNER_HTML[category], isPortal ? 18 : 15, 2.15)
  const lockBadge = isSealed
    ? `<span class="dnd-pin__lock" aria-hidden="true">${lucideSvg(LOCK_INNER_HTML, 9, 2.6)}</span>`
    : ''
  const hiddenBadge = hidden
    ? `<span class="dnd-pin__hidden-badge" aria-hidden="true">${lucideSvg(EYE_OFF_INNER_HTML, 9, 2.5)}</span>`
    : ''

  // Форма «капли»: тёмный графит с обводкой цветом категории (у портала — золотой).
  // Внутри — круглый медальон с иконкой категории; без SVG-градиентов и id,
  // поэтому десятки одинаковых меток не конфликтуют по идентификаторам.
  return `<span class="dnd-pin dnd-pin--${isPortal ? 'portal' : 'poi'}${isSealed ? ' dnd-pin--sealed' : ''}${hidden ? ' dnd-pin--hidden' : ''}" data-category="${category}">
  <span class="dnd-pin__halo" aria-hidden="true"></span>
  <svg class="dnd-pin__shape" viewBox="0 0 44 52" aria-hidden="true" focusable="false">
    <path d="M22 51.2C18.7 43.6 5.8 34.6 5.8 22C5.8 12.2 13 5.2 22 5.2C31 5.2 38.2 12.2 38.2 22C38.2 34.6 25.3 43.6 22 51.2Z" fill="#1b1410" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
  </svg>
  <span class="dnd-pin__disc" aria-hidden="true">${iconSvg}${lockBadge}${hiddenBadge}</span>
</span>`
}

function getPinHtml(
  category: MarkerCategory,
  kind: MarkerIconKind,
  hidden: boolean,
): string {
  const key = `${category}:${kind}:${hidden ? 'hidden' : 'visible'}`
  const cached = innerHtmlCache.get(key)
  if (cached !== undefined) return cached
  const html = buildPinHtml(category, kind, hidden)
  innerHtmlCache.set(key, html)
  return html
}

export function getMarkerDivIcon(
  category: MarkerCategory,
  kind: MarkerIconKind,
  hidden = false,
): L.DivIcon {
  const key = `${category}:${kind}:${hidden ? 'hidden' : 'visible'}`
  const cached = divIconCache.get(key)
  if (cached !== undefined) return cached

  const meta = MARKER_CATEGORY_META[category]
  const isPortal = kind !== 'poi'
  const icon = L.divIcon({
    className: `dnd-marker-icon dnd-marker-icon--${kind} ${meta.toneClass}${hidden ? ' dnd-marker-icon--dm-hidden' : ''}`,
    html: getPinHtml(category, kind, hidden),
    iconSize: isPortal ? [46, 55] : [40, 47],
    iconAnchor: isPortal ? [23, 53] : [20, 46],
    popupAnchor: [0, -44],
    tooltipAnchor: isPortal ? [0, -50] : [0, -42],
  })
  divIconCache.set(key, icon)
  return icon
}
