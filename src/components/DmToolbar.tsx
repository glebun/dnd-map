import type { ReactElement } from 'react'
import {
  AlertTriangle,
  Check,
  Crosshair,
  Download,
  HardDriveDownload,
  LoaderCircle,
  LogOut,
  Map as MapIcon,
  MapPinPlus,
  MousePointerClick,
  Move,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { UI_TEXT } from '../content/uiText'
import type { DmTool } from '../types/dm'
import type {
  DiskSaveStatus,
  LocalStudioScanStatus,
} from '../types/localStudio'
import type { DraftStatus } from '../utils/campaignDraft'

export interface DmToolbarProps {
  tool: DmTool
  onToolChange: (tool: DmTool) => void
  isDirty: boolean
  draftStatus: DraftStatus
  draftSavedAt: number | null
  onReset: () => void
  onExport: () => void
  onExitDmMode: () => void
  /** Локальная студия доступна только в dev при успешном ping. */
  localStudio: boolean
  scanStatus: LocalStudioScanStatus
  diskSaveStatus: DiskSaveStatus
  diskSavedAt: number | null
  campaignCount: number
  campaignDeleting: boolean
  onNewCampaign: () => void
  onRefreshFiles: () => void
  onOpenMapManager: () => void
  onSaveToDisk: () => void
  onDeleteCampaign: () => void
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
  onExitDmMode,
  localStudio,
  scanStatus,
  diskSaveStatus,
  diskSavedAt,
  campaignCount,
  campaignDeleting,
  onNewCampaign,
  onRefreshFiles,
  onOpenMapManager,
  onSaveToDisk,
  onDeleteCampaign,
}: DmToolbarProps): ReactElement {
  const isAddMode = tool === 'add'
  const isSavingToDisk = localStudio && diskSaveStatus === 'saving'
  const isScanning = scanStatus === 'scanning'
  const studioBusy = isSavingToDisk || campaignDeleting
  const deleteCampaignDisabled = studioBusy || campaignCount <= 1

  let statusText: string = UI_TEXT.dmDraftIdle
  let StatusIcon = Save
  let statusColor = 'text-[#6988ae]'
  let statusSpinning = false

  if (localStudio && isSavingToDisk) {
    statusText = UI_TEXT.studioSaving
    StatusIcon = LoaderCircle
    statusColor = 'text-[#7aa6db]'
    statusSpinning = true
  } else if (localStudio && diskSaveStatus === 'error') {
    statusText = UI_TEXT.studioSaveError
    StatusIcon = AlertTriangle
    statusColor = 'text-[#f0a58c]'
  } else if (draftStatus === 'error') {
    statusText = UI_TEXT.dmDraftError
    StatusIcon = AlertTriangle
    statusColor = 'text-[#f0a58c]'
  } else if (isDirty && draftStatus === 'saved' && draftSavedAt !== null) {
    statusText = UI_TEXT.dmDraftSaved.replace('{time}', formatTime(draftSavedAt))
    StatusIcon = Check
    statusColor = 'text-[#b9d3ae]'
  } else if (localStudio && diskSaveStatus === 'saved' && diskSavedAt !== null) {
    statusText = UI_TEXT.studioSavedAt.replace('{time}', formatTime(diskSavedAt))
    StatusIcon = HardDriveDownload
    statusColor = 'text-[#b9d3ae]'
  }

  return (
    <section
      aria-label={UI_TEXT.dmToolbarAria}
      className="dm-toolbar absolute bottom-3 left-3 z-[1060] w-[min(420px,calc(100vw-24px))] rounded-2xl border border-[#597eac]/60 bg-[#101b28]/95 p-2.5 shadow-[0_18px_45px_rgba(0,0,0,0.55)] backdrop-blur-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#7aa6db]/45 bg-[#7aa6db]/10 px-2.5 py-1 text-[10px] font-bold tracking-[0.13em] text-[#97bbe8] uppercase">
          <ShieldCheck aria-hidden="true" className="size-3.5" />
          {UI_TEXT.dmToolbarTitle}
        </span>

        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium ${statusColor}`}
          >
            <StatusIcon
              aria-hidden="true"
              className={`size-3.5 shrink-0 ${statusSpinning ? 'animate-spin' : ''}`}
            />
            <span className="truncate">{statusText}</span>
          </span>
          <button
            type="button"
            onClick={onExitDmMode}
            title={UI_TEXT.dmExitHint}
            aria-label={UI_TEXT.dmExitHint}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-[#8d7050]/55 bg-[#1d150f]/70 px-1.5 py-1 text-[10px] font-medium whitespace-nowrap text-[#d9c3a1] transition-colors hover:border-[#c9a46a]/80 hover:bg-[#2b1d13] hover:text-[#f7e7c9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72]"
          >
            <LogOut aria-hidden="true" className="size-3.5 shrink-0 text-[#c9a46a]" />
            {UI_TEXT.dmExit}
          </button>
        </div>
      </div>

      <div className="mt-2 flex items-center rounded-lg border border-[#4b688b]/50 bg-[#0c141d]/80 p-0.5">
        <button
          type="button"
          aria-pressed={tool === 'move'}
          onClick={() => onToolChange('move')}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7aa6db] ${
            tool === 'move'
              ? 'bg-[#7aa6db] text-[#0f1c2b] shadow-sm'
              : 'text-[#96acc6] hover:bg-[#162435] hover:text-[#ccdef4]'
          }`}
        >
          <Move aria-hidden="true" className="size-3.5" />
          {UI_TEXT.dmToolMove}
        </button>
        <button
          type="button"
          aria-pressed={isAddMode}
          onClick={() => onToolChange('add')}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7aa6db] ${
            isAddMode
              ? 'bg-[#7aa6db] text-[#0f1c2b] shadow-sm'
              : 'text-[#96acc6] hover:bg-[#162435] hover:text-[#ccdef4]'
          }`}
        >
          <MapPinPlus aria-hidden="true" className="size-3.5" />
          {UI_TEXT.dmToolAdd}
        </button>
      </div>

      <p
        className={`mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug ${
          isAddMode ? 'text-[#9abee9]' : 'text-[#7a96b8]'
        }`}
      >
        {isAddMode ? (
          <Crosshair aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-[#7aa6db]" />
        ) : (
          <MousePointerClick
            aria-hidden="true"
            className="mt-0.5 size-3.5 shrink-0 text-[#7195c2]"
          />
        )}
        <span>{isAddMode ? UI_TEXT.dmToolAddHint : UI_TEXT.dmToolMoveHint}</span>
      </p>

      {localStudio && (
        <div className="mt-2.5 border-t border-[#4a678a]/30 pt-2.5">
          <div className="flex items-center gap-1.5 text-[9px] font-semibold tracking-[0.14em] text-[#7591b4] uppercase">
            <HardDriveDownload aria-hidden="true" className="size-3 text-[#769fd1]" />
            {UI_TEXT.studioLocalBadge}
          </div>

          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onNewCampaign}
              disabled={studioBusy}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#4b688b]/55 bg-[#101b28]/80 px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-[#bed1e8] transition-colors hover:border-[#7195c2]/80 hover:bg-[#162435] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus aria-hidden="true" className="size-3.5 shrink-0 text-[#7aa6db]" />
              {UI_TEXT.studioNewCampaign}
            </button>
            <button
              type="button"
              onClick={onRefreshFiles}
              disabled={isScanning || studioBusy}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#4b688b]/55 bg-[#101b28]/80 px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-[#bed1e8] transition-colors hover:border-[#7195c2]/80 hover:bg-[#162435] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db] disabled:cursor-wait disabled:opacity-55"
            >
              <RefreshCw
                aria-hidden="true"
                className={`size-3.5 shrink-0 text-[#7195c2] ${isScanning ? 'animate-spin' : ''}`}
              />
              {isScanning ? UI_TEXT.studioScanning : UI_TEXT.studioRefreshFiles}
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenMapManager}
            disabled={studioBusy}
            className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#4b688b]/55 bg-[#101b28]/80 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap text-[#bed1e8] transition-colors hover:border-[#7195c2]/80 hover:bg-[#162435] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <MapIcon aria-hidden="true" className="size-3.5 shrink-0 text-[#7195c2]" />
            {UI_TEXT.studioMapManager}
          </button>

          <button
            type="button"
            onClick={onSaveToDisk}
            disabled={studioBusy}
            className="sidebar-cta mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#98bdeb]/55 px-3 py-2 font-display text-[17px] font-bold text-[#101d2d] transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a8c9f1] active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
          >
            {isSavingToDisk ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <HardDriveDownload aria-hidden="true" className="size-4" />
            )}
            {isSavingToDisk ? UI_TEXT.studioSaving : UI_TEXT.studioSaveToDisk}
          </button>

          <button
            type="button"
            onClick={onDeleteCampaign}
            disabled={deleteCampaignDisabled}
            title={
              campaignCount <= 1
                ? UI_TEXT.studioDeleteCampaignUnavailable
                : UI_TEXT.studioDeleteCampaign
            }
            className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#a8553f]/55 bg-[#3a1c14]/55 px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap text-[#f0a58c] transition-colors hover:border-[#d67a66]/80 hover:bg-[#4a2118] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0a58c] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#a8553f]/55 disabled:hover:bg-[#3a1c14]/55"
          >
            {campaignDeleting ? (
              <LoaderCircle aria-hidden="true" className="size-3.5 shrink-0 animate-spin" />
            ) : (
              <Trash2 aria-hidden="true" className="size-3.5 shrink-0" />
            )}
            {UI_TEXT.studioDeleteCampaign}
          </button>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[#4a678a]/30 pt-2.5">
        <button
          type="button"
          onClick={onReset}
          disabled={!isDirty || isSavingToDisk}
          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#4d6b90]/65 bg-[#162435]/80 px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-[#bed1e8] transition-colors hover:border-[#7195c2]/80 hover:bg-[#1c2f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa6db] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#4d6b90]/65 disabled:hover:bg-[#162435]/80"
        >
          <RotateCcw aria-hidden="true" className="size-3.5 shrink-0" />
          {UI_TEXT.dmReset}
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={isSavingToDisk}
          title={localStudio ? 'Запасной вариант: скачать campaign.json файлом' : undefined}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold whitespace-nowrap transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a8c9f1] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 ${
            localStudio
              ? 'border-[#4d6b90]/65 bg-[#162435]/80 text-[#bed1e8] hover:border-[#7195c2]/80 hover:bg-[#1c2f45]'
              : 'sidebar-cta border-[#98bdeb]/55 text-[#101d2d] hover:brightness-105'
          }`}
        >
          <Download aria-hidden="true" className="size-3.5 shrink-0" />
          {UI_TEXT.dmExport}
        </button>
      </div>
    </section>
  )
}
