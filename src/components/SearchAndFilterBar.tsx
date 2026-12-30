import { useId, useMemo } from 'react'
import type { KeyboardEvent, ReactElement } from 'react'
import {
  ChevronRight,
  EyeOff,
  Globe2,
  MapPin,
  RotateCcw,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { MARKER_CATEGORY_META } from '../content/markerCategories'
import { UI_TEXT } from '../content/uiText'
import {
  MARKER_CATEGORIES,
  type CampaignMap,
  type MarkerCategory,
} from '../types/campaign'
import {
  MAX_SEARCH_RESULTS,
  countVisibleMarkersByCategory,
  formatCountTemplate,
  formatMapTemplate,
  searchVisibleMarkers,
  type SearchScope,
} from '../utils/searchMarkers'

export interface SearchSelection {
  mapId: string
  markerId: string
  category: MarkerCategory
}

export interface SearchAndFilterBarProps {
  maps: readonly CampaignMap[]
  currentMap: CampaignMap
  /** В Режиме Мастера скрытые метки участвуют в поиске и счётчиках фильтров. */
  dmMode: boolean
  query: string
  onQueryChange: (query: string) => void
  scope: SearchScope
  onScopeChange: (scope: SearchScope) => void
  disabledCategories: ReadonlySet<MarkerCategory>
  onToggleCategory: (category: MarkerCategory) => void
  onResetCategories: () => void
  onSelectResult: (selection: SearchSelection) => void
}

export function SearchAndFilterBar({
  maps,
  currentMap,
  dmMode,
  query,
  onQueryChange,
  scope,
  onScopeChange,
  disabledCategories,
  onToggleCategory,
  onResetCategories,
  onSelectResult,
}: SearchAndFilterBarProps): ReactElement {
  const resultsId = useId()
  const trimmedQuery = query.trim()

  const counts = useMemo(
    () => countVisibleMarkersByCategory(currentMap.markers, dmMode),
    [currentMap.markers, dmMode],
  )
  const availableCategories = useMemo(
    () => MARKER_CATEGORIES.filter((category) => counts[category] > 0),
    [counts],
  )
  const results = useMemo(
    () => searchVisibleMarkers(maps, currentMap.id, query, scope, dmMode),
    [maps, currentMap.id, query, scope, dmMode],
  )

  const showResults = trimmedQuery.length > 0
  const visibleResults = results.slice(0, MAX_SEARCH_RESULTS)
  const hasDisabledCategories = disabledCategories.size > 0
  const mapScopeHint = formatMapTemplate(UI_TEXT.searchInMap, currentMap.name)

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Escape') return
    if (query.length > 0) {
      event.preventDefault()
      onQueryChange('')
    } else {
      event.currentTarget.blur()
    }
  }

  return (
    <section
      aria-label={UI_TEXT.searchAria}
      className="app-backdrop relative z-[1150] shrink-0 border-b border-[#415b7a]/45"
    >
      <div className="mx-auto w-full max-w-[920px] px-3 py-2.5 sm:px-5">
        {/* Поиск и переключатель области поиска */}
        <div className="search-panel rounded-2xl border border-[#4b688b]/55 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2 p-2">
          <div className="relative min-w-[190px] flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#7591b4]"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder={UI_TEXT.searchPlaceholder}
              aria-label={`${UI_TEXT.searchAria}: ${currentMap.name}`}
              aria-controls={showResults ? resultsId : undefined}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              className="search-input h-9 w-full rounded-lg border border-[#4b688b]/45 bg-[#0c141d]/85 pr-9 pl-9 text-sm text-[#d9e4f2] transition-colors outline-none placeholder:text-[#88a1bf]/60 focus:border-[#7aa6db]/75 focus:ring-1 focus:ring-[#7aa6db]/35"
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label={UI_TEXT.clearSearch}
                title={UI_TEXT.clearSearch}
                className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[#88a1bf] transition-colors hover:bg-[#7aa6db]/12 hover:text-[#b3cff2] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7aa6db]"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label={UI_TEXT.scopeSwitchAria}
            className="flex shrink-0 items-center rounded-lg border border-[#4b688b]/50 bg-[#0c141d]/80 p-0.5"
          >
            <button
              type="button"
              aria-pressed={scope === 'map'}
              title={mapScopeHint}
              onClick={() => onScopeChange('map')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7aa6db] sm:px-2.5 sm:text-xs ${
                scope === 'map'
                  ? 'bg-[#7aa6db] text-[#0f1c2b] shadow-sm'
                  : 'text-[#96acc6] hover:bg-[#162435] hover:text-[#ccdef4]'
              }`}
            >
              <MapPin aria-hidden="true" className="size-3.5" />
              {UI_TEXT.scopeMap}
            </button>
            <button
              type="button"
              aria-pressed={scope === 'world'}
              onClick={() => onScopeChange('world')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7aa6db] sm:px-2.5 sm:text-xs ${
                scope === 'world'
                  ? 'bg-[#7aa6db] text-[#0f1c2b] shadow-sm'
                  : 'text-[#96acc6] hover:bg-[#162435] hover:text-[#ccdef4]'
              }`}
            >
              <Globe2 aria-hidden="true" className="size-3.5" />
              {UI_TEXT.scopeWorld}
            </button>
          </div>
        </div>

        {/* Фильтры категорий с количеством меток на текущей карте */}
        {(availableCategories.length > 0 || hasDisabledCategories) && (
          <div
            role="group"
            aria-label={UI_TEXT.filtersAria}
            className="flex items-center gap-1.5 overflow-x-auto border-t border-[#4b688b]/25 px-2.5 pt-2 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <span className="mr-0.5 hidden shrink-0 items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-[#6484ab] uppercase xl:inline-flex">
              <SlidersHorizontal aria-hidden="true" className="size-3.5" />
              {UI_TEXT.filtersLabel}
            </span>

            {availableCategories.map((category) => {
              const meta = MARKER_CATEGORY_META[category]
              const Icon = meta.icon
              const isEnabled = !disabledCategories.has(category)
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={isEnabled}
                  onClick={() => onToggleCategory(category)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7aa6db] ${
                    isEnabled
                      ? 'border-[#769fd1]/55 bg-[#1c2f45] text-[#bed5f1] hover:border-[#7aa6db]/80 hover:bg-[#223854]'
                      : 'border-[#3d5471]/40 bg-[#0e1722]/55 text-[#507095] line-through decoration-[#507095]/60 hover:border-[#507095]/60 hover:text-[#7995b7]'
                  }`}
                >
                  <span className={`${meta.toneClass} category-dot`} aria-hidden="true" />
                  <Icon aria-hidden="true" className="size-3.5" />
                  <span>{meta.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      isEnabled
                        ? 'bg-[#7aa6db]/15 text-[#9abee9]'
                        : 'bg-[#3d5471]/20 text-[#5b7da6]'
                    }`}
                  >
                    {counts[category]}
                  </span>
                </button>
              )
            })}

            {hasDisabledCategories && (
              <button
                type="button"
                onClick={onResetCategories}
                className="ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2 py-1 text-[11px] font-semibold text-[#89aad2] transition-colors hover:border-[#769fd1]/35 hover:bg-[#1c2f45] hover:text-[#c4daf6] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7aa6db]"
              >
                <RotateCcw aria-hidden="true" className="size-3" />
                {UI_TEXT.resetFilters}
              </button>
            )}
          </div>
        )}
        </div>

      {/* Выпадающий список результатов поиска */}
      {showResults && (
        <div
          id={resultsId}
          aria-label={UI_TEXT.searchResultsAria}
          className="search-panel dnd-scroll absolute top-full left-1/2 z-[1160] mt-2 max-h-[min(56vh,390px)] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 overflow-y-auto rounded-2xl border border-[#4b688b]/55 shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#4a678a]/30 px-3.5 py-2 text-[10px] font-semibold tracking-[0.13em] text-[#7591b4] uppercase">
            <span>{formatCountTemplate(UI_TEXT.searchFoundCount, results.length)}</span>
            <span className="truncate tracking-normal text-[#5f80a9] normal-case">
              {scope === 'map' ? mapScopeHint : UI_TEXT.scopeWorld}
            </span>
          </div>

          {visibleResults.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-5 py-7 text-center">
              <span className="flex size-11 items-center justify-center rounded-full border border-[#4b688b]/40 bg-[#0e1722]/70 text-[#7195c2]">
                <SearchX aria-hidden="true" className="size-5" />
              </span>
              <p className="font-display text-[22px] leading-tight font-semibold text-[#cbdcf1]">
                {UI_TEXT.searchEmptyTitle}
              </p>
              <p className="max-w-[300px] text-xs leading-relaxed text-[#7a95b7]">
                {UI_TEXT.searchEmptyHint}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#4a678a]/20">
              {visibleResults.map((result) => {
                const meta = MARKER_CATEGORY_META[result.marker.category]
                const Icon = meta.icon
                return (
                  <li key={`${result.mapId}:${result.marker.id}`}>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectResult({
                          mapId: result.mapId,
                          markerId: result.marker.id,
                          category: result.marker.category,
                        })
                      }
                      className="group flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[#1c2f45]/60 focus-visible:bg-[#1c2f45]/70 focus-visible:outline-none"
                    >
                      <span
                        className={`flex size-9 shrink-0 items-center justify-center rounded-full border bg-[#0e1722]/70 ${meta.toneClass}`}
                        style={{
                          borderColor: 'var(--cat-border)',
                          backgroundColor: 'var(--cat-soft)',
                          color: 'var(--cat-accent)',
                        }}
                      >
                        <Icon aria-hidden="true" className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-display text-[19px] leading-tight font-semibold text-[#d5e3f5] group-hover:text-[#e3eefc]">
                            {result.marker.name}
                          </span>
                          <span
                            className={`hidden shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.1em] uppercase sm:inline ${meta.toneClass}`}
                            style={{
                              borderColor: 'var(--cat-border)',
                              color: 'var(--cat-accent)',
                            }}
                          >
                            {meta.label}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-[#90a7c3]">
                          {result.marker.shortDesc}
                        </span>
                        <span className="mt-1 flex items-center gap-1.5 text-[11px] text-[#5e80a9]">
                          {result.marker.hidden && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#597eac]/45 bg-[#152334]/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#7aa6db]">
                              <EyeOff aria-hidden="true" className="size-2.5" />
                              {UI_TEXT.dmHiddenBadge}
                            </span>
                          )}
                          <MapPin aria-hidden="true" className="size-3 shrink-0 text-[#7195c2]" />
                          <span className="truncate">{result.mapPath}</span>
                        </span>
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-[#527198] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[#7aa6db]"
                      />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {results.length > MAX_SEARCH_RESULTS && (
            <p className="border-t border-[#4a678a]/25 px-3.5 py-2 text-[11px] text-[#5f80a9]">
              Показаны первые {MAX_SEARCH_RESULTS} из {results.length}.
            </p>
          )}
        </div>
      )}
      </div>
    </section>
  )
}
