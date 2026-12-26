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
      className="app-backdrop relative z-[1150] shrink-0 border-b border-[#7c603f]/45"
    >
      <div className="mx-auto w-full max-w-[920px] px-3 py-2.5 sm:px-5">
        {/* Поиск и переключатель области поиска */}
        <div className="search-panel rounded-2xl border border-[#8f6f47]/55 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2 p-2">
          <div className="relative min-w-[190px] flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#b79a72]"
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
              className="search-input h-9 w-full rounded-lg border border-[#8f6f47]/45 bg-[#120e0a]/85 pr-9 pl-9 text-sm text-[#f4ead7] transition-colors outline-none placeholder:text-[#bfa888]/60 focus:border-[#e3bd72]/75 focus:ring-1 focus:ring-[#e3bd72]/35"
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label={UI_TEXT.clearSearch}
                title={UI_TEXT.clearSearch}
                className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[#bfa888] transition-colors hover:bg-[#e3bd72]/12 hover:text-[#f7dfae] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e3bd72]"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label={UI_TEXT.scopeSwitchAria}
            className="flex shrink-0 items-center rounded-lg border border-[#8f6f47]/50 bg-[#120e0a]/80 p-0.5"
          >
            <button
              type="button"
              aria-pressed={scope === 'map'}
              title={mapScopeHint}
              onClick={() => onScopeChange('map')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e3bd72] sm:px-2.5 sm:text-xs ${
                scope === 'map'
                  ? 'bg-[#e3bd72] text-[#23160a] shadow-sm'
                  : 'text-[#c9b393] hover:bg-[#2b1d13] hover:text-[#f7e7c9]'
              }`}
            >
              <MapPin aria-hidden="true" className="size-3.5" />
              {UI_TEXT.scopeMap}
            </button>
            <button
              type="button"
              aria-pressed={scope === 'world'}
              onClick={() => onScopeChange('world')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e3bd72] sm:px-2.5 sm:text-xs ${
                scope === 'world'
                  ? 'bg-[#e3bd72] text-[#23160a] shadow-sm'
                  : 'text-[#c9b393] hover:bg-[#2b1d13] hover:text-[#f7e7c9]'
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
            className="flex items-center gap-1.5 overflow-x-auto border-t border-[#8f6f47]/25 px-2.5 pt-2 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <span className="mr-0.5 hidden shrink-0 items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-[#a58c6a] uppercase xl:inline-flex">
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
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e3bd72] ${
                    isEnabled
                      ? 'border-[#d9b36e]/55 bg-[#3a291b] text-[#f6e2b9] hover:border-[#e3bd72]/80 hover:bg-[#483421]'
                      : 'border-[#6f5a3f]/40 bg-[#17110c]/55 text-[#8b765b] line-through decoration-[#8b765b]/60 hover:border-[#8b765b]/60 hover:text-[#b49c7c]'
                  }`}
                >
                  <span className={`${meta.toneClass} category-dot`} aria-hidden="true" />
                  <Icon aria-hidden="true" className="size-3.5" />
                  <span>{meta.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      isEnabled
                        ? 'bg-[#e3bd72]/15 text-[#f0d193]'
                        : 'bg-[#6f5a3f]/20 text-[#9a8467]'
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
                className="ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2 py-1 text-[11px] font-semibold text-[#d9b982] transition-colors hover:border-[#d9b36e]/35 hover:bg-[#3a291b] hover:text-[#fbe7bf] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e3bd72]"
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
          className="search-panel dnd-scroll absolute top-full left-1/2 z-[1160] mt-2 max-h-[min(56vh,390px)] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 overflow-y-auto rounded-2xl border border-[#8f6f47]/55 shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#8a6d4a]/30 px-3.5 py-2 text-[10px] font-semibold tracking-[0.13em] text-[#b79a72] uppercase">
            <span>{formatCountTemplate(UI_TEXT.searchFoundCount, results.length)}</span>
            <span className="truncate tracking-normal text-[#9d876b] normal-case">
              {scope === 'map' ? mapScopeHint : UI_TEXT.scopeWorld}
            </span>
          </div>

          {visibleResults.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-5 py-7 text-center">
              <span className="flex size-11 items-center justify-center rounded-full border border-[#8f6f47]/40 bg-[#17110c]/70 text-[#c9a46a]">
                <SearchX aria-hidden="true" className="size-5" />
              </span>
              <p className="font-display text-[22px] leading-tight font-semibold text-[#f4e4c8]">
                {UI_TEXT.searchEmptyTitle}
              </p>
              <p className="max-w-[300px] text-xs leading-relaxed text-[#b29c7f]">
                {UI_TEXT.searchEmptyHint}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#8a6d4a]/20">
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
                      className="group flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[#3a291b]/60 focus-visible:bg-[#3a291b]/70 focus-visible:outline-none"
                    >
                      <span
                        className={`flex size-9 shrink-0 items-center justify-center rounded-full border bg-[#17110c]/70 ${meta.toneClass}`}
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
                          <span className="truncate font-display text-[19px] leading-tight font-semibold text-[#f8ead2] group-hover:text-[#fff5e0]">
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
                        <span className="mt-0.5 block truncate text-xs text-[#c3ae90]">
                          {result.marker.shortDesc}
                        </span>
                        <span className="mt-1 flex items-center gap-1.5 text-[11px] text-[#9e8769]">
                          {result.marker.hidden && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#b38b52]/45 bg-[#2a1d12]/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#e3bd72]">
                              <EyeOff aria-hidden="true" className="size-2.5" />
                              {UI_TEXT.dmHiddenBadge}
                            </span>
                          )}
                          <MapPin aria-hidden="true" className="size-3 shrink-0 text-[#c9a46a]" />
                          <span className="truncate">{result.mapPath}</span>
                        </span>
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-[#8f785b] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[#e3bd72]"
                      />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {results.length > MAX_SEARCH_RESULTS && (
            <p className="border-t border-[#8a6d4a]/25 px-3.5 py-2 text-[11px] text-[#9d876b]">
              Показаны первые {MAX_SEARCH_RESULTS} из {results.length}.
            </p>
          )}
        </div>
      )}
      </div>
    </section>
  )
}
