import type { ReactElement } from 'react'
import {
  AlertTriangle,
  Check,
  Crosshair,
  Download,
  MapPinPlus,
  MousePointerClick,
  Move,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react'
import { UI_TEXT } from '../content/uiText'
import type { DmTool } from '../types/dm'
import type { DraftStatus } from '../utils/campaignDraft'

export interface DmToolbarProps {
  tool: DmTool
  onToolChange: (tool: DmTool) => void
  isDirty: boolean
  draftStatus: DraftStatus
  draftSavedAt: number | null
  onReset: () => void
  onExport: () => void
}

function formatTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

export function DmToolbar({
  tool,
  onToolChange,
  isDirty,
  draftStatus,
  draftSavedAt,
  onReset,
  onExport,
}: DmToolbarProps): ReactElement {
  const isAddMode = tool === 'add'

  const statusText =
    draftStatus === 'error'
      ? UI_TEXT.dmDraftError
      : isDirty && draftStatus === 'saved' && draftSavedAt !== null
        ? UI_TEXT.dmDraftSaved.replace('{time}', formatTime(draftSavedAt))
        : UI_TEXT.dmDraftIdle

  const StatusIcon =
    draftStatus === 'error' ? AlertTriangle : isDirty && draftStatus === 'saved' ? Check : Save

  const statusColor =
    draftStatus === 'error'
      ? 'text-[#f0a58c]'
      : isDirty && draftStatus === 'saved'
        ? 'text-[#b9d3ae]'
        : 'text-[#a58f72]'

  return (
    <section
      aria-label={UI_TEXT.dmToolbarAria}
      className="dm-toolbar absolute bottom-3 left-3 z-[1060] w-[min(calc(100%-24px),370px)] rounded-2xl border border-[#b38b52]/60 bg-[#1d150f]/95 p-2.5 shadow-[0_18px_45px_rgba(0,0,0,0.55)] backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#e3bd72]/45 bg-[#e3bd72]/10 px-2.5 py-1 text-[10px] font-bold tracking-[0.13em] text-[#efd190] uppercase">
          <ShieldCheck aria-hidden="true" className="size-3.5" />
          {UI_TEXT.dmToolbarTitle}
        </span>

        <span
          role="status"
          aria-live="polite"
          className={`inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium ${statusColor}`}
        >
          <StatusIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="truncate">{statusText}</span>
        </span>
      </div>

      <div className="mt-2 flex items-center rounded-lg border border-[#8f6f47]/50 bg-[#120e0a]/80 p-0.5">
        <button
          type="button"
          aria-pressed={tool === 'move'}
          onClick={() => onToolChange('move')}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e3bd72] ${
            tool === 'move'
              ? 'bg-[#e3bd72] text-[#23160a] shadow-sm'
              : 'text-[#c9b393] hover:bg-[#2b1d13] hover:text-[#f7e7c9]'
          }`}
        >
          <Move aria-hidden="true" className="size-3.5" />
          {UI_TEXT.dmToolMove}
        </button>
        <button
          type="button"
          aria-pressed={isAddMode}
          onClick={() => onToolChange('add')}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e3bd72] ${
            isAddMode
              ? 'bg-[#e3bd72] text-[#23160a] shadow-sm'
              : 'text-[#c9b393] hover:bg-[#2b1d13] hover:text-[#f7e7c9]'
          }`}
        >
          <MapPinPlus aria-hidden="true" className="size-3.5" />
          {UI_TEXT.dmToolAdd}
        </button>
      </div>

      <p
        className={`mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug ${
          isAddMode ? 'text-[#f0d193]' : 'text-[#b39d7f]'
        }`}
      >
        {isAddMode ? (
          <Crosshair aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-[#e3bd72]" />
        ) : (
          <MousePointerClick
            aria-hidden="true"
            className="mt-0.5 size-3.5 shrink-0 text-[#c9a46a]"
          />
        )}
        <span>{isAddMode ? UI_TEXT.dmToolAddHint : UI_TEXT.dmToolMoveHint}</span>
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[#8a6d4a]/30 pt-2.5">
        <button
          type="button"
          onClick={onReset}
          disabled={!isDirty}
          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#8d7050]/65 bg-[#2b1d13]/80 px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-[#ecdaba] transition-colors hover:border-[#c9a46a]/80 hover:bg-[#3a291b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#8d7050]/65 disabled:hover:bg-[#2b1d13]/80"
        >
          <RotateCcw aria-hidden="true" className="size-3.5 shrink-0" />
          {UI_TEXT.dmReset}
        </button>
        <button
          type="button"
          onClick={onExport}
          className="sidebar-cta inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#f2d391]/55 px-2 py-1.5 text-[11px] font-bold whitespace-nowrap text-[#26180b] transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7dba2] active:scale-[0.99]"
        >
          <Download aria-hidden="true" className="size-3.5 shrink-0" />
          {UI_TEXT.dmExport}
        </button>
      </div>
    </section>
  )
}
