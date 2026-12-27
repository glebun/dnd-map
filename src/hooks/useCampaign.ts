import { useCallback, useEffect, useState } from 'react'
import type { Campaign, CampaignIndex } from '../types/campaign'
import { isCampaign, isCampaignIndex } from '../utils/campaignGuards'
import { campaignJsonUrl, campaignsIndexUrl } from '../utils/campaignUrls'

export type CampaignErrorStage = 'index' | 'campaign'

export interface CampaignLoadError {
  /** Где произошла ошибка: реестр index.json или файл campaign.json. */
  stage: CampaignErrorStage
  message: string
}

export interface UseCampaignResult {
  status: 'loading' | 'ready' | 'error'
  campaign: Campaign | null
  /** Реестр campaigns/index.json (доступен в состоянии ready — используется переключателем кампейнов). */
  index: CampaignIndex | null
  error: CampaignLoadError | null
  retry: () => void
  /** Обновляет базовую кампанию после сохранения campaign.json на диск (без перезагрузки). */
  applySavedCampaign: (saved: Campaign) => void
}

type CampaignLoadState =
  | { status: 'loading'; campaign: null; index: null; error: null }
  | { status: 'ready'; campaign: Campaign; index: CampaignIndex; error: null }
  | { status: 'error'; campaign: null; index: null; error: CampaignLoadError }

class CampaignLoadFailure extends Error {
  readonly stage: CampaignErrorStage

  constructor(stage: CampaignErrorStage, message: string) {
    super(message)
    this.name = 'CampaignLoadFailure'
    this.stage = stage
  }
}

// ---------------------------------------------------------------------------
// Загрузка JSON по сети с отменой и понятными ошибками.
// ---------------------------------------------------------------------------

async function fetchJson(
  url: string,
  signal: AbortSignal,
  stage: CampaignErrorStage,
  label: string,
): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new CampaignLoadFailure(
      stage,
      `Не удалось запросить ${label}. Проверьте соединение с сервером.`,
    )
  }

  if (!response.ok) {
    throw new CampaignLoadFailure(
      stage,
      `Не удалось загрузить ${label}: сервер ответил HTTP ${response.status}.`,
    )
  }

  try {
    return (await response.json()) as unknown
  } catch {
    if (signal.aborted) throw new Error('Загрузка отменена')
    throw new CampaignLoadFailure(
      stage,
      `Файл (${label}) повреждён: не удалось разобрать JSON.`,
    )
  }
}

/**
 * Загружает реестр public/campaigns/index.json, выбирает кампанию
 * (из URL-параметра ?campaign=... или defaultCampaignId) и читает её campaign.json.
 * При смене campaignId или вызове retry предыдущий запрос отменяется через AbortController.
 */
export function useCampaign(campaignIdFromUrl?: string): UseCampaignResult {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<CampaignLoadState>({
    status: 'loading',
    campaign: null,
    index: null,
    error: null,
  })

  const retry = useCallback(() => {
    setAttempt((value) => value + 1)
  }, [])

  const applySavedCampaign = useCallback((saved: Campaign) => {
    setState((previous) =>
      previous.status === 'ready' && previous.campaign.id === saved.id
        ? { ...previous, campaign: saved }
        : previous,
    )
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const requestedId = campaignIdFromUrl?.trim() ? campaignIdFromUrl.trim() : null

    setState({ status: 'loading', campaign: null, index: null, error: null })

    const load = async (): Promise<void> => {
      try {
        const indexRaw = await fetchJson(
          campaignsIndexUrl(),
          controller.signal,
          'index',
          'реестр кампаний (campaigns/index.json)',
        )
        if (!isCampaignIndex(indexRaw)) {
          throw new CampaignLoadFailure('index', 'Реестр кампаний имеет неожиданный формат.')
        }

        const targetId = requestedId ?? indexRaw.defaultCampaignId
        const entry = indexRaw.campaigns.find((item) => item.id === targetId)
        if (!entry) {
          const available = indexRaw.campaigns.map((item) => item.id).join(', ')
          throw new CampaignLoadFailure(
            'campaign',
            `Кампания «${targetId}» не найдена в реестре.${available ? ` Доступные кампании: ${available}.` : ''}`,
          )
        }

        const campaignRaw = await fetchJson(
          campaignJsonUrl(entry.id),
          controller.signal,
          'campaign',
          `кампания «${entry.name}» (campaigns/${entry.id}/campaign.json)`,
        )
        if (!isCampaign(campaignRaw)) {
          throw new CampaignLoadFailure(
            'campaign',
            `Кампания «${entry.name}» имеет неожиданный формат данных.`,
          )
        }
        if (campaignRaw.id !== entry.id) {
          throw new CampaignLoadFailure(
            'campaign',
            `ID кампании в файле («${campaignRaw.id}») не совпадает с записью в реестре («${entry.id}»).`,
          )
        }

        if (!active) return
        setState({ status: 'ready', campaign: campaignRaw, index: indexRaw, error: null })
      } catch (error) {
        if (!active || controller.signal.aborted) return
        const failure =
          error instanceof CampaignLoadFailure
            ? error
            : new CampaignLoadFailure(
                'campaign',
                error instanceof Error && error.message
                  ? error.message
                  : 'Неизвестная ошибка загрузки.',
              )
        setState({
          status: 'error',
          campaign: null,
          index: null,
          error: { stage: failure.stage, message: failure.message },
        })
      }
    }

    void load()

    return () => {
      active = false
      controller.abort()
    }
  }, [campaignIdFromUrl, attempt])

  return {
    status: state.status,
    campaign: state.campaign,
    index: state.index,
    error: state.error,
    retry,
    applySavedCampaign,
  }
}
