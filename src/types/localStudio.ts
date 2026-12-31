import type { Campaign, CampaignMap } from './campaign'

/** Доступность локального dev-API студии. */
export type LocalStudioStatus = 'checking' | 'available' | 'unavailable'

/** Состояние ручного сканирования maps/ и images/. */
export type LocalStudioScanStatus = 'idle' | 'scanning' | 'error'

export interface LocalStudioScanResult {
  maps: string[]
  images: string[]
}

export interface LocalStudioCreateInput {
  id: string
  name: string
  description: string
}

export interface LocalStudioCreateResponse {
  ok: true
  campaign: Campaign
}

export interface LocalStudioScanResponse extends LocalStudioScanResult {
  ok: true
}

export interface LocalStudioSaveResponse {
  ok: true
  campaign: Campaign
}

export interface LocalStudioDeleteResponse {
  ok: true
  deletedCampaignId: string
  defaultCampaignId: string
  remainingCampaignIds: string[]
}

export interface LocalStudioErrorBody {
  ok: false
  error: string
}

/** Статус сохранения campaign.json на диск (только локальная студия). */
export type DiskSaveStatus = 'idle' | 'saving' | 'saved' | 'error'

/** Подсказка после создания нового кампейна: показывается только для него. */
export interface StudioHintState {
  campaignId: string
}

/** Изменяемые поля существующей карты в менеджере карт. */
export interface MapUpdatePatch {
  name?: string
  image?: string
  width?: number
  height?: number
  level?: CampaignMap['level']
  parentId?: string | null
}

/** Плоский узел дерева карт для списка в MapManagerModal. */
export interface FlatCampaignMapNode {
  map: CampaignMap
  depth: number
}
