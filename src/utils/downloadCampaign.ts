import type { Campaign } from '../types/campaign'

/** Имя файла, которое получает Мастер при экспорте. */
export const CAMPAIGN_EXPORT_FILENAME = 'campaign.json'

/** Аккуратно отформатированный campaign.json с завершающим переводом строки. */
export function formatCampaignJson(campaign: Campaign): string {
  return `${JSON.stringify(campaign, null, 2)}\n`
}

/**
 * Формирует Blob с campaign.json и запускает скачивание через временную ссылку.
 * Object URL освобождается после запуска загрузки.
 */
export function downloadCampaignJson(campaign: Campaign): string {
  const blob = new Blob([formatCampaignJson(campaign)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = CAMPAIGN_EXPORT_FILENAME
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return CAMPAIGN_EXPORT_FILENAME
}
