import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowRight,
  EyeOff,
  Image as ImageIcon,
  Lock,
  MapPinned,
  MousePointerClick,
  Pencil,
  ScrollText,
  Trash2,
  X,
} from 'lucide-react'
import { MARKER_CATEGORY_META } from '../content/markerCategories'
import { LEVEL_LABELS, UI_TEXT } from '../content/uiText'
import type { CampaignMap, MapMarker } from '../types/campaign'
import { campaignMarkerImageUrl } from '../utils/campaignUrls'
import { formatMapTemplate } from '../utils/searchMarkers'

export interface SidebarLocation {
  map: CampaignMap
  marker: MapMarker
}

export interface LocationSidebarProps {
  campaignId: string
  /** Выбранная метка; null закрывает панель (контент остаётся для анимации выезда). */
  location: SidebarLocation | null
  /** Название карты-цели для активного портала; null — портал без цели или не портал. */
  targetMapName: string | null
  /** В Режиме Мастера показываются заметки Мастера и кнопки редактирования/удаления. */
  dmMode: boolean
  onEdit: () => void
  onDelete: () => void
  onClose: () => void
  onOpenTargetMap: (mapId: string) => void
}

export function LocationSidebar({
  campaignId,
  location,
  targetMapName,
  dmMode,
  onEdit,
  onDelete,
  onClose,
  onOpenTargetMap,
}: LocationSidebarProps): ReactElement {
  // Последняя открытая локация: нужна, чтобы контент не исчезал в момент
  // анимации выезда панели, когда location уже стал null.
  const [cachedLocation, setCachedLocation] = useState<SidebarLocation | null>(null)
  useEffect(() => {
    if (location !== null) setCachedLocation(location)
  }, [location])

  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)

  const isOpen = location !== null
  const display = location ?? cachedLocation
  const meta = display ? MARKER_CATEGORY_META[display.marker.category] : null
  const CategoryIcon: LucideIcon | null = meta?.icon ?? null
  const imageUrl = display?.marker.image
    ? campaignMarkerImageUrl(campaignId, display.marker.image)
    : null
  const imageBroken = imageUrl !== null && failedImageUrl === imageUrl
  const isPortal = display?.marker.type === 'portal'
  const isActivePortal = isPortal && targetMapName !== null
  const targetMapId = isActivePortal ? display?.marker.targetMapId : undefined

  return (
    <aside
      className={`location-sidebar absolute inset-y-0 right-0 z-[1080] flex w-full max-w-[400px] flex-col overflow-hidden border-l border-[#597eac]/45 shadow-[-18px_0_45px_rgba(0,0,0,0.55)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
        isOpen ? 'translate-x-0' : 'pointer-events-none translate-x-full'
      }`}
      aria-hidden={!isOpen}
      aria-label={display && meta ? `${meta.label}: ${display.marker.name}` : undefined}
      inert={!isOpen}
    >
      {display && meta && CategoryIcon && (
        <>
          {/* Закреплённая шапка: бейджи категории и кнопка закрытия */}
          <div className="relative z-10 flex shrink-0 items-start justify-between gap-3 border-b border-[#4a678a]/35 px-5 pt-5 pb-4">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className={`sidebar-category-badge ${meta.toneClass}`}>
                <CategoryIcon aria-hidden="true" className="size-3.5" />
                {meta.label}
              </span>
              {dmMode && display.marker.hidden && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#5f88ba]/45 bg-[#152334]/80 px-2.5 py-1 text-[10px] font-semibold tracking-[0.1em] text-[#7aa6db] uppercase">
                  <EyeOff aria-hidden="true" className="size-3" />
                  {UI_TEXT.dmHiddenBadge}
                </span>
              )}
              {isPortal && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-[0.12em] uppercase ${
                    isActivePortal
                      ? 'border-[#7aa6db]/50 bg-[#7aa6db]/12 text-[#9abce6]'
                      : 'border-[#54749b]/45 bg-[#101b28]/70 text-[#859fbe]'
                  }`}
                >
                  {isActivePortal ? (
                    <ArrowRight aria-hidden="true" className="size-3" />
                  ) : (
                    <Lock aria-hidden="true" className="size-3" />
                  )}
                  {isActivePortal ? UI_TEXT.portalTypeLabel : UI_TEXT.sealedTypeLabel}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={UI_TEXT.sidebarClose}
              title={UI_TEXT.sidebarClose}
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#4d6b90]/45 bg-[#101b28]/70 text-[#a5bbd5] transition-colors hover:border-[#7aa6db]/70 hover:bg-[#1c2f45] hover:text-[#d7e7fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
            >
              <X aria-hidden="true" className="size-[18px]" />
            </button>
          </div>

          <div className="sidebar-scroll relative z-10 min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-8">
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] font-semibold tracking-[0.16em] text-[#7591b4] uppercase">
              <MapPinned aria-hidden="true" className="size-3.5 text-[#769fd1]" />
              <span>{UI_TEXT.sidebarMapLabel}:</span>
              <span className="text-[#97b7de]">{display.map.name}</span>
              <span aria-hidden="true" className="text-[#476385]">
                ·
              </span>
              <span className="text-[#6a89af]">{LEVEL_LABELS[display.map.level]}</span>
            </p>

            <h2 className="mt-2 font-display text-[34px] leading-[1.04] font-bold tracking-[0.01em] text-[#dfebf9] sm:text-[38px]">
              {display.marker.name}
            </h2>
            <p className="mt-2.5 font-display text-[19px] leading-snug text-[#a4bad4] italic">
              {display.marker.shortDesc}
            </p>

            {/* Место под иллюстрацию локации */}
            <div className="sidebar-illustration mt-5 aspect-video w-full overflow-hidden rounded-md border border-[#597eac]/30">
              {imageUrl && !imageBroken ? (
                <img
                  key={imageUrl}
                  src={imageUrl}
                  alt={display.marker.name}
                  loading="lazy"
                  className="relative z-10 h-full w-full object-cover"
                  onError={() => setFailedImageUrl(imageUrl)}
                />
              ) : (
                <div className="relative flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-[#5f80a9]">
                  <CategoryIcon
                    aria-hidden="true"
                    strokeWidth={1.15}
                    className={`size-14 opacity-60 sm:size-16 ${meta.toneClass}`}
                    style={{ color: 'var(--cat-accent)' }}
                  />
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-[0.14em] text-[#55769e] uppercase">
                    <ImageIcon aria-hidden="true" className="size-3.5" />
                    {UI_TEXT.sidebarIllustrationPlaceholder}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-6">
              <h3 className="sidebar-rule font-display text-[21px] font-semibold tracking-[0.03em] text-[#c3d6ed]">
                {UI_TEXT.sidebarAboutTitle}
              </h3>
              <p className="mt-3 text-[15px] leading-[1.7] whitespace-pre-line text-[#abbdd3]">
                {display.marker.fullDesc}
              </p>
            </div>

            {dmMode && (
              <>
                <section className="dm-notes-panel mt-6 rounded-xl border border-[#5f88ba]/50 p-4">
                  <h3 className="flex items-center gap-2 font-display text-[21px] leading-tight font-semibold tracking-[0.02em] text-[#9bbfec]">
                    <ScrollText aria-hidden="true" className="size-[18px] text-[#7aa6db]" />
                    {UI_TEXT.dmNotesTitle}
                  </h3>
                  <p className="mt-2 text-sm leading-[1.65] whitespace-pre-line text-[#bdd2eb]">
                    {display.marker.dmNotes.trim() || UI_TEXT.dmNotesEmpty}
                  </p>
                </section>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onEdit}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#7aa6db]/55 bg-[#7aa6db]/12 px-3 py-2.5 text-sm font-semibold text-[#9bbfec] transition-colors hover:border-[#7aa6db]/80 hover:bg-[#7aa6db]/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db]"
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                    {UI_TEXT.dmEdit}
                  </button>
                  <button
                    type="button"
                    onClick={onDelete}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#b85f4d]/55 bg-[#3a1a14]/60 px-3 py-2.5 text-sm font-semibold text-[#f0b09b] transition-colors hover:border-[#d9826c]/80 hover:bg-[#4a2119] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0a58c]"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    {UI_TEXT.dmDelete}
                  </button>
                </div>
              </>
            )}

            {isActivePortal && targetMapName !== null && (
              <div className="mt-7 border-t border-[#4a678a]/30 pt-5">
                <button
                  type="button"
                  onClick={() => {
                    if (targetMapId) onOpenTargetMap(targetMapId)
                  }}
                  className="sidebar-cta group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#98bdeb]/55 px-4 py-3.5 text-left font-display text-[19px] font-bold tracking-[0.01em] text-[#101d2d] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a8c9f1] active:scale-[0.99]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <ArrowRight
                      aria-hidden="true"
                      className="size-5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                    />
                    <span className="min-w-0 break-words">
                      {formatMapTemplate(UI_TEXT.openMapCta, targetMapName)}
                    </span>
                  </span>
                </button>
                <p className="mt-2.5 flex items-start justify-center gap-1.5 text-center text-xs leading-snug text-[#718eb2] italic">
                  <MousePointerClick
                    aria-hidden="true"
                    className="mt-0.5 size-3.5 shrink-0 text-[#7195c2]"
                  />
                  <span>{UI_TEXT.portalDoubleClickHint}</span>
                </p>
              </div>
            )}

            {isPortal && !isActivePortal && (
              <div className="mt-7 flex items-start gap-3 rounded-xl border border-dashed border-[#5a7ca6]/45 bg-[#0d1520]/70 p-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#54749b]/45 bg-[#172638] text-[#92a8c4]">
                  <Lock aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-display text-[20px] leading-tight font-semibold text-[#c1d3ea]">
                    {UI_TEXT.portalSealedTitle}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#7390b4]">
                    {UI_TEXT.portalSealedHint}
                  </p>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  )
}
