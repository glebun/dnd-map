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
                  className="flex shrink-0 items-center px-0.5 text-[#517096]"
                >
                  <ChevronRight className="size-4" />
                </li>
              )}
              <li className="shrink-0">
                {isCurrent ? (
                  <span
                    aria-current="page"
                    className="inline-flex rounded-md bg-[#1c2f45] px-2.5 py-1.5 font-display text-[15px] font-semibold text-[#a0c3ee] shadow-inner"
                  >
                    {map.name}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate(map.id)}
                    className="inline-flex cursor-pointer rounded-md px-2.5 py-1.5 text-[#a9bcd4] transition-colors hover:bg-[#1a2b40] hover:text-[#dbe9fa] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#769fd1]"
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
