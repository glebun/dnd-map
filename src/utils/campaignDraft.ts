import type { Campaign } from '../types/campaign'
import { isCampaign } from './campaignGuards'

/** Версия формата записи черновика в localStorage (не путать с schemaVersion кампании). */
export const DRAFT_FORMAT_VERSION = 1

export type DraftStatus = 'idle' | 'saved' | 'error'

export interface LoadedCampaignDraft {
  campaign: Campaign
  savedAt: number
}

export interface SaveDraftResult {
  ok: boolean
  savedAt?: number
}

interface CampaignDraftRecord {
  formatVersion: number
  campaignId: string
  savedAt: number
  campaign: Campaign
}

export function draftStorageKey(campaignId: string): string {
  return `dnd-map:draft:v${DRAFT_FORMAT_VERSION}:${campaignId}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Читает черновик кампании. Битый JSON, чужая кампания или невалидная структура
 * отбрасываются, а испорченная запись удаляется. Ошибки localStorage не всплывают в UI.
 */
export function loadCampaignDraft(campaignId: string): LoadedCampaignDraft | null {
  if (typeof window === 'undefined') return null
  const key = draftStorageKey(campaignId)
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) {
      window.localStorage.removeItem(key)
      return null
    }

    const record = parsed as Partial<CampaignDraftRecord>
    const valid =
      record.formatVersion === DRAFT_FORMAT_VERSION &&
      record.campaignId === campaignId &&
      typeof record.savedAt === 'number' &&
      Number.isFinite(record.savedAt) &&
      isCampaign(record.campaign) &&
      record.campaign.id === campaignId

    if (!valid) {
      window.localStorage.removeItem(key)
      return null
    }

    return {
      campaign: record.campaign as Campaign,
      savedAt: record.savedAt as number,
    }
  } catch {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // localStorage может быть недоступен (приватный режим/политика) — молча игнорируем.
    }
    return null
  }
}

/** Сохраняет рабочий черновик; при переполнении квоты или запрете вернёт ok: false. */
export function saveCampaignDraft(campaign: Campaign): SaveDraftResult {
  if (typeof window === 'undefined') return { ok: false }
  const savedAt = Date.now()
  const record: CampaignDraftRecord = {
    formatVersion: DRAFT_FORMAT_VERSION,
    campaignId: campaign.id,
    savedAt,
    campaign,
  }
  try {
    window.localStorage.setItem(draftStorageKey(campaign.id), JSON.stringify(record))
    return { ok: true, savedAt }
  } catch {
    return { ok: false }
  }
}

export function clearCampaignDraft(campaignId: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(draftStorageKey(campaignId))
  } catch {
    // Игнорируем недоступность localStorage.
  }
}
