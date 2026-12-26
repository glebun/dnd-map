import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactElement } from 'react'
import { Check, ChevronDown, ScrollText } from 'lucide-react'
import { UI_TEXT } from '../content/uiText'
import type { CampaignIndex } from '../types/campaign'

export interface CampaignSwitcherProps {
  campaigns: CampaignIndex['campaigns']
  currentCampaignId: string
  onSelect: (campaignId: string) => void
}

/**
 * Выпадающий список переключения кампейнов для верхней панели.
 * Доступность: кнопка с aria-haspopup="listbox"/aria-expanded, список role="listbox",
 * опции role="option" с aria-selected, закрытие по клику вне и Escape.
 */
export function CampaignSwitcher({
  campaigns,
  currentCampaignId,
  onSelect,
}: CampaignSwitcherProps): ReactElement {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const listboxId = useId()

  const current = campaigns.find((campaign) => campaign.id === currentCampaignId)

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: MouseEvent | TouchEvent): void => {
      const target = event.target
      if (target instanceof Node && rootRef.current && !rootRef.current.contains(target)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      // Не даём Esc одновременно закрыть боковую панель / поднять карту на уровень выше.
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      buttonRef.current?.focus()
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  function handleSelect(campaignId: string): void {
    setOpen(false)
    onSelect(campaignId)
  }

  function handleButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      window.setTimeout(() => {
        const selectedIndex = campaigns.findIndex((item) => item.id === currentCampaignId)
        const targetIndex = selectedIndex >= 0 ? selectedIndex : 0
        optionRefs.current[targetIndex]?.focus()
      }, 0)
    }
  }

  function handleOptionKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    const count = campaigns.length
    if (count === 0) return
    let nextIndex: number | null = null
    if (event.key === 'ArrowDown') nextIndex = (index + 1) % count
    else if (event.key === 'ArrowUp') nextIndex = (index - 1 + count) % count
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = count - 1
    if (nextIndex === null) return
    event.preventDefault()
    optionRefs.current[nextIndex]?.focus()
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={handleButtonKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={`${UI_TEXT.campaignSwitcherAria}: ${current?.name ?? UI_TEXT.campaignSwitcherEmpty}`}
        title={UI_TEXT.campaignSwitcherHint}
        className={`inline-flex h-9 max-w-[230px] cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-[#f2e1c2] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72] sm:max-w-[250px] sm:px-2.5 ${
          open
            ? 'border-[#e3bd72]/75 bg-[#33241a] text-[#fff0d2] shadow-[0_0_16px_rgba(227,189,114,0.2)]'
            : 'border-[#8d7050]/60 bg-[#23170f]/80 hover:border-[#c9a46a]/75 hover:bg-[#2f2117]'
        }`}
      >
        <ScrollText
          aria-hidden="true"
          className={`hidden size-4 shrink-0 sm:block ${open ? 'text-[#e3bd72]' : 'text-[#c9a46a]'}`}
        />
        <span className="hidden text-[9px] font-semibold tracking-[0.12em] text-[#b79a72] uppercase lg:inline">
          {UI_TEXT.campaignSwitcherLabel}
        </span>
        <span className="min-w-0 truncate font-display text-[16px] leading-none font-semibold text-[#f7e7c8] sm:text-[17px]">
          {current?.name ?? UI_TEXT.campaignSwitcherEmpty}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-4 shrink-0 text-[#b79a72] transition-transform duration-200 ${open ? 'rotate-180 text-[#e3bd72]' : ''}`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={UI_TEXT.campaignSwitcherListAria}
          className="absolute top-full right-0 z-[1250] mt-2 w-[min(340px,calc(100vw-24px))] rounded-xl border border-[#b38b52]/60 bg-[#1d150f]/98 p-1.5 shadow-[0_22px_55px_rgba(0,0,0,0.65)] backdrop-blur-md"
        >
          {campaigns.length === 0 ? (
            <p className="px-3 py-4 text-center text-sm text-[#bfa888]">
              {UI_TEXT.campaignSwitcherEmpty}
            </p>
          ) : (
            <div className="dnd-scroll max-h-[330px] space-y-1 overflow-y-auto">
              {campaigns.map((campaign, index) => {
                const isSelected = campaign.id === currentCampaignId
                return (
                  <button
                    key={campaign.id}
                    ref={(element) => {
                      optionRefs.current[index] = element
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(campaign.id)}
                    onKeyDown={(event) => handleOptionKeyDown(event, index)}
                    className={`group flex w-full cursor-pointer items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#e3bd72] ${
                      isSelected
                        ? 'border-[#e3bd72]/45 bg-[#e3bd72]/10'
                        : 'border-transparent hover:border-[#8f6f47]/50 hover:bg-[#2b1d13]/80'
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate font-display text-[19px] leading-tight font-bold ${
                          isSelected
                            ? 'text-[#f7d99b]'
                            : 'text-[#ecd9b8] group-hover:text-[#fff0d2]'
                        }`}
                      >
                        {campaign.name}
                      </span>
                      <span className="mt-1 line-clamp-2 block text-[11px] leading-relaxed text-[#ad977a]">
                        {campaign.description}
                      </span>
                    </span>
                    {isSelected && (
                      <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border border-[#e3bd72]/40 bg-[#e3bd72]/12 px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.08em] text-[#efd190] uppercase">
                        <Check aria-hidden="true" className="size-3" strokeWidth={2.6} />
                        <span className="hidden sm:inline">
                          {UI_TEXT.campaignSwitcherCurrentBadge}
                        </span>
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
