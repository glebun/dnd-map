import { Fragment } from 'react'
import type { ReactElement } from 'react'
import { ChevronRight } from 'lucide-react'
import { UI_TEXT } from '../content/uiText'
import type { CampaignMap } from '../types/campaign'
import { buildBreadcrumbTrail } from '../utils/mapHierarchy'

export interface BreadcrumbsProps {
  maps: readonly CampaignMap[]
  currentMapId: string
  onNavigate: (mapId: string) => void
  ariaLabel?: string
}

export function Breadcrumbs({
  maps,
  currentMapId,
  onNavigate,
  ariaLabel = UI_TEXT.breadcrumbsAria,
}: BreadcrumbsProps): ReactElement | null {
  const trail = buildBreadcrumbTrail(maps, currentMapId)
  if (trail.length === 0) return null

  return (
    <nav
      aria-label={ariaLabel}
      className="-mx-1 min-w-0 overflow-x-auto px-1 py-1 [scrollbar-width:thin]"
    >
      <ol className="flex w-max min-w-full items-center gap-0.5 whitespace-nowrap text-sm">
        {trail.map((map, index) => {
          const isCurrent = map.id === currentMapId
          return (
            <Fragment key={map.id}>
              {index > 0 && (
                <li
                  aria-hidden="true"
                  className="flex shrink-0 items-center px-0.5 text-[#8e7659]"
                >
                  <ChevronRight className="size-4" />
                </li>
              )}
              <li className="shrink-0">
                {isCurrent ? (
                  <span
                    aria-current="page"
                    className="inline-flex rounded-md bg-[#3a291b] px-2.5 py-1.5 font-display text-[15px] font-semibold text-[#f5d999] shadow-inner"
                  >
                    {map.name}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate(map.id)}
                    className="inline-flex cursor-pointer rounded-md px-2.5 py-1.5 text-[#d8c5a5] transition-colors hover:bg-[#33241a] hover:text-[#fff2d6] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d9b36e]"
                  >
                    {map.name}
                  </button>
                )}
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
