/**
 * Абсолютные URL к статическим файлам из public/ с учётом base из Vite.
 * Пути внутри кампании всегда относительные POSIX-пути (например, "maps/world.svg").
 */
const BASE_URL = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`

const EXTERNAL_HTTP_PATTERN = /^https?:\/\//i
const ANY_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

function encodePathSegments(relativePath: string): string {
  return relativePath
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

function assetUrl(relativePath: string): string {
  return `${BASE_URL}${encodePathSegments(relativePath)}`
}

export function campaignsIndexUrl(): string {
  return assetUrl('campaigns/index.json')
}

export function campaignJsonUrl(campaignId: string): string {
  return assetUrl(`campaigns/${campaignId}/campaign.json`)
}

/** Список изображений кампейна, сформированный scripts/generate-assets.mjs. */
export function campaignAssetsUrl(campaignId: string): string {
  return assetUrl(`campaigns/${campaignId}/assets.json`)
}

export function campaignMapImageUrl(campaignId: string, imagePath: string): string {
  return assetUrl(`campaigns/${campaignId}/${imagePath}`)
}

/** Добавляет ?v=<version> к URL, чтобы сбросить кэш превью после пересканирования файлов. */
export function withCacheVersion(
  url: string | null | undefined,
  version: number,
): string | null {
  if (!url) return null
  if (!version) return url
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}v=${version}`
}

/**
 * Проверяет, что строка — корректный внешний HTTP(S)-URL изображения.
 * Протокол-относительные `//host/...`, `data:` и `javascript:` не считаются внешними.
 */
export function isExternalImageUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!EXTERNAL_HTTP_PATTERN.test(trimmed)) return false
  try {
    const url = new URL(trimmed)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0
  } catch {
    return false
  }
}

/**
 * URL изображения метки для <img src>:
 * - внешний http(s)-URL используется как есть;
 * - локальный путь разрешается относительно папки текущего кампейна;
 * - недопустимые значения (другой протокол, absolute/.. пути) возвращают null.
 */
export function campaignMarkerImageUrl(campaignId: string, imagePath: string): string | null {
  const trimmed = imagePath.trim()
  if (trimmed.length === 0) return null

  if (EXTERNAL_HTTP_PATTERN.test(trimmed)) {
    return isExternalImageUrl(trimmed) ? trimmed : null
  }

  if (
    ANY_SCHEME_PATTERN.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\')
  ) {
    return null
  }

  const segments = trimmed.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return null
  }

  return campaignMapImageUrl(campaignId, trimmed)
}
