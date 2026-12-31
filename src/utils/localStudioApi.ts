import { UI_TEXT } from '../content/uiText'
import type { Campaign } from '../types/campaign'
import type {
  LocalStudioCreateInput,
  LocalStudioCreateResponse,
  LocalStudioDeleteResponse,
  LocalStudioScanResponse,
  LocalStudioScanResult,
  LocalStudioSaveResponse,
} from '../types/localStudio'
import { isCampaign } from './campaignGuards'

const STUDIO_BASE = '/__local-studio'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

async function studioRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${STUDIO_BASE}${path}`, {
      cache: 'no-store',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    })
  } catch {
    throw new Error(UI_TEXT.studioNetworkError)
  }

  let payload: unknown = null
  try {
    payload = (await response.json()) as unknown
  } catch {
    payload = null
  }

  if (!response.ok) {
    const message =
      isRecord(payload) && typeof payload.error === 'string' && payload.error.trim().length > 0
        ? payload.error
        : `HTTP ${response.status}`
    throw new Error(message)
  }

  if (!isRecord(payload) || payload.ok !== true) {
    throw new Error(UI_TEXT.studioResponseError)
  }
  return payload as T
}

/** Проверяет, запущен ли локальный dev-API (используется вместе с import.meta.env.DEV). */
export async function pingLocalStudio(): Promise<boolean> {
  try {
    const response = await fetch(`${STUDIO_BASE}/ping`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) return false
    const payload: unknown = await response.json()
    return isRecord(payload) && payload.ok === true
  } catch {
    return false
  }
}

export async function createLocalCampaign(input: LocalStudioCreateInput): Promise<Campaign> {
  const response = await studioRequest<LocalStudioCreateResponse>('/campaigns', {
    method: 'POST',
    body: JSON.stringify(input),
  })
  if (!isCampaign(response.campaign)) {
    throw new Error(UI_TEXT.studioResponseError)
  }
  return response.campaign
}

export async function scanLocalCampaign(campaignId: string): Promise<LocalStudioScanResult> {
  const response = await studioRequest<LocalStudioScanResponse>(
    `/campaigns/${encodeURIComponent(campaignId)}/scan`,
    { method: 'POST' },
  )
  if (!isStringArray(response.maps) || !isStringArray(response.images)) {
    throw new Error(UI_TEXT.studioResponseError)
  }
  return { maps: response.maps, images: response.images }
}

export async function saveLocalCampaign(
  campaignId: string,
  campaign: Campaign,
): Promise<Campaign> {
  const response = await studioRequest<LocalStudioSaveResponse>(
    `/campaigns/${encodeURIComponent(campaignId)}/save`,
    {
      method: 'PUT',
      body: JSON.stringify(campaign),
    },
  )
  if (!isCampaign(response.campaign)) {
    throw new Error(UI_TEXT.studioResponseError)
  }
  return response.campaign
}

/** Удаляет кампейн и его папку на диске (только локальный dev-API). */
export async function deleteCampaign(campaignId: string): Promise<LocalStudioDeleteResponse> {
  const response = await studioRequest<LocalStudioDeleteResponse>(
    `/campaigns/${encodeURIComponent(campaignId)}`,
    { method: 'DELETE' },
  )
  if (
    typeof response.deletedCampaignId !== 'string' ||
    typeof response.defaultCampaignId !== 'string' ||
    !isStringArray(response.remainingCampaignIds)
  ) {
    throw new Error(UI_TEXT.studioResponseError)
  }
  return response
}
