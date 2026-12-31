/**
 * Dev-only Local Studio API для npm run dev.
 *
 * Плагин подключается только в режиме разработки (см. vite.config.ts) и не попадает
 * в production-сборку и vite preview. Все операции с файловой системой ограничены
 * папкой public/campaigns/<id>/ и файлом открытых досье. ID проверяется slug-регуляркой, пути
 * проверяются на выход за пределы папки кампейна, JSON пишется атомарно.
 */
import { randomBytes } from 'node:crypto'
import { readFile, readdir, rename, rm, stat, unlink, writeFile, mkdir } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'
import { publicJournalPath, publicJournalSchema } from './src/journey/journalData.ts'
import { activeSession } from './server/master-session.mjs'

const PREFIX = '/__local-studio'
const MAX_BODY_BYTES = 5 * 1024 * 1024
const MAX_CAMPAIGN_ID_LENGTH = 64

/** Тот же паттерн, что и в scripts/validate-campaigns.mjs. */
const ID_PATTERN = /^[a-z0-9]+(?:[_-][a-z0-9]+)*$/
const SCHEMA_VERSION = 1
const MAP_LEVELS = ['world', 'region', 'city', 'dungeon'] as const
const LEVEL_RANK: Record<string, number> = { world: 0, region: 1, city: 2, dungeon: 3 }
const MARKER_CATEGORIES = ['region', 'city', 'tavern', 'shop', 'dungeon', 'poi', 'npc']
const MARKER_TYPES = ['portal', 'poi']

/** Расширения, которые видны в сканере карт и галерее (как в задании). */
const SCAN_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'])
/** Расширения, допустимые для image карты в валидаторе проекта. */
const MAP_IMAGE_EXTENSIONS = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'])
const MARKER_IMAGE_EXTENSIONS = MAP_IMAGE_EXTENSIONS

const CAMPAIGN_KEYS = ['schemaVersion', 'id', 'name', 'description', 'startMapId', 'maps']
const MAP_KEYS = ['id', 'name', 'level', 'parentId', 'image', 'width', 'height', 'markers']
const MARKER_KEYS = [
  'id',
  'name',
  'category',
  'coords',
  'type',
  'targetMapId',
  'shortDesc',
  'fullDesc',
  'dmNotes',
  'hidden',
  'image',
]

interface StudioError extends Error {
  statusCode?: number
}

function studioError(message: string, statusCode = 400): StudioError {
  const error = new Error(message) as StudioError
  error.statusCode = statusCode
  return error
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  if (res.writableEnded) return
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(`${JSON.stringify(payload)}\n`)
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const contentType = String(req.headers['content-type'] ?? '').toLowerCase()
    if (!contentType.includes('application/json')) {
      req.resume()
      reject(studioError('Ожидается Content-Type: application/json.', 415))
      return
    }

    let size = 0
    let settled = false
    const chunks: Buffer[] = []

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      size += buffer.length
      if (size > MAX_BODY_BYTES) {
        settled = true
        chunks.length = 0
        req.resume()
        reject(studioError('Слишком большой объём данных (лимит 5 МБ).', 413))
        return
      }
      chunks.push(buffer)
    })

    req.on('end', () => {
      if (settled) return
      settled = true
      try {
        const raw = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '')
        if (raw.trim().length === 0) {
          reject(studioError('Пустое тело запроса: ожидается JSON.', 400))
          return
        }
        resolve(JSON.parse(raw) as unknown)
      } catch {
        reject(studioError('Некорректный JSON в теле запроса.', 400))
      }
    })

    req.on('error', (error) => {
      if (settled) return
      settled = true
      reject(error)
    })
  })
}

/** Проверяет, что путь находится строго внутри baseDir (без prefix-трюков). */
function isInsideDirectory(baseDir: string, targetPath: string): boolean {
  const relativePath = path.relative(baseDir, targetPath)
  return (
    relativePath.length > 0 &&
    !relativePath.startsWith('..') &&
    !path.isAbsolute(relativePath)
  )
}

function resolveCampaignDir(campaignsDir: string, campaignId: string): string {
  if (
    typeof campaignId !== 'string' ||
    campaignId.length === 0 ||
    campaignId.length > MAX_CAMPAIGN_ID_LENGTH ||
    !ID_PATTERN.test(campaignId)
  ) {
    throw studioError('Некорректный ID кампейна: допустим slug из строчных латинских букв, цифр, «_» и «-».', 400)
  }
  const resolved = path.resolve(campaignsDir, campaignId)
  if (!isInsideDirectory(campaignsDir, resolved) || path.dirname(resolved) !== campaignsDir) {
    throw studioError('Недопустимый путь кампейна.', 400)
  }
  return resolved
}

/** Безопасно разрешает относительный POSIX-путь внутри папки кампейна. */
function resolveRelativeAsset(campaignDir: string, relativePath: unknown, where: string): string {
  if (!isNonEmptyString(relativePath)) {
    throw studioError(`${where}: путь должен быть непустой строкой.`)
  }
  const value = relativePath
  if (
    value.includes('\0') ||
    value.includes('\\') ||
    value.startsWith('/') ||
    /^[A-Za-z]:/.test(value) ||
    value.includes('://') ||
    value !== value.trim()
  ) {
    throw studioError(`${where}: некорректный относительный путь «${value}».`)
  }
  const segments = value.split('/')
  if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) {
    throw studioError(`${where}: путь «${value}» выходит за пределы папки кампейна.`)
  }
  const resolved = path.resolve(campaignDir, ...segments)
  if (!isInsideDirectory(campaignDir, resolved)) {
    throw studioError(`${where}: путь «${value}» выходит за пределы папки кампейна.`)
  }
  return resolved
}

async function isRegularFile(filePath: string): Promise<boolean> {
  try {
    const info = await stat(filePath)
    return info.isFile()
  } catch {
    return false
  }
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await stat(targetPath)
    return true
  } catch {
    return false
  }
}

async function atomicWriteFile(targetPath: string, content: string): Promise<void> {
  const directory = path.dirname(targetPath)
  const suffix = `${process.pid}.${Date.now()}.${randomBytes(4).toString('hex')}`
  const tempPath = path.join(directory, `.${path.basename(targetPath)}.${suffix}.tmp`)
  await writeFile(tempPath, content, 'utf8')

  try {
    await rename(tempPath, targetPath)
    return
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    // На Windows rename поверх существующего файла может вернуть EPERM/EEXIST/EBUSY
    // (например, пока файл читает watcher). Делаем безопасную замену через backup.
    if (code !== 'EPERM' && code !== 'EEXIST' && code !== 'EBUSY' && code !== 'EACCES') {
      try {
        await unlink(tempPath)
      } catch {
        // Временный файл уже удалён — игнорируем.
      }
      throw error
    }
  }

  const backupPath = path.join(directory, `.${path.basename(targetPath)}.${suffix}.bak`)
  let movedOriginal = false
  try {
    if (await pathExists(targetPath)) {
      await rename(targetPath, backupPath)
      movedOriginal = true
    }
    await rename(tempPath, targetPath)
    if (movedOriginal) {
      try {
        await unlink(backupPath)
      } catch {
        // Резервная копия не удалилась — не критично, основная запись уже выполнена.
      }
    }
  } catch (error) {
    if (movedOriginal && !(await pathExists(targetPath))) {
      try {
        await rename(backupPath, targetPath)
      } catch {
        // Не удалось откатить из backup — пробуем хотя бы не потерять temp.
      }
    }
    try {
      await unlink(tempPath)
    } catch {
      // Игнорируем.
    }
    throw error
  }
}

async function readJsonFile(filePath: string, label: string): Promise<unknown> {
  let text: string
  try {
    text = await readFile(filePath, 'utf8')
  } catch {
    throw studioError(`Не удалось прочитать ${label}.`, 404)
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, '')) as unknown
  } catch {
    throw studioError(`${label} повреждён: не удалось разобрать JSON.`, 500)
  }
}

/** Рекурсивно собирает изображения внутри rootDir; возвращает пути относительно campaignDir. */
async function scanImageFolder(
  rootDir: string,
  campaignDir: string,
  allowedExtensions: ReadonlySet<string>,
): Promise<string[]> {
  const collected: string[] = []

  async function walk(currentDir: string): Promise<void> {
    let entries
    try {
      entries = await readdir(currentDir, { withFileTypes: true })
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT' && currentDir === rootDir) return
      throw error
    }

    for (const entry of entries) {
      // Скрытые файлы/папки и симлинки не индексируем.
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue
      const fullPath = path.join(currentDir, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath)
        continue
      }
      if (!entry.isFile()) continue
      const extension = path.extname(entry.name).toLowerCase()
      if (!allowedExtensions.has(extension)) continue
      if (!isInsideDirectory(campaignDir, fullPath)) continue
      collected.push(path.relative(campaignDir, fullPath).split(path.sep).join('/'))
    }
  }

  await walk(rootDir)
  collected.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return collected
}

async function readSvgDimensions(
  filePath: string,
): Promise<{ width: number; height: number; source: string } | null> {
  const text = (await readFile(filePath, 'utf8')).replace(/^\uFEFF/, '')
  const svgTagMatch = text.match(/<svg\b[^>]*>/i)
  if (!svgTagMatch) return null
  const tag = svgTagMatch[0]

  const viewBoxMatch = tag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i)
  if (viewBoxMatch) {
    const numbers = viewBoxMatch[1].trim().split(/[\s,]+/).map(Number)
    if (numbers.length === 4 && numbers.every(Number.isFinite) && numbers[2] > 0 && numbers[3] > 0) {
      return { width: numbers[2], height: numbers[3], source: 'viewBox' }
    }
  }

  const widthMatch = tag.match(/\bwidth\s*=\s*["']\s*([0-9.]+)(?:px)?\s*["']/i)
  const heightMatch = tag.match(/\bheight\s*=\s*["']\s*([0-9.]+)(?:px)?\s*["']/i)
  if (widthMatch && heightMatch) {
    const width = Number(widthMatch[1])
    const height = Number(heightMatch[1])
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { width, height, source: 'width/height' }
    }
  }
  return null
}

function buildPlaceholderWorldSvg(campaignName: string): string {
  const gridLines: string[] = []
  for (let x = 100; x < 1600; x += 100) {
    gridLines.push(
      `<line x1="${x}" y1="100" x2="${x}" y2="960" stroke="#b9a88c" stroke-width="${x % 200 === 0 ? 1.4 : 0.8}" opacity="${x % 200 === 0 ? 0.55 : 0.35}"/>`,
    )
  }
  for (let y = 200; y < 1000; y += 100) {
    gridLines.push(
      `<line x1="40" y1="${y}" x2="1560" y2="${y}" stroke="#b9a88c" stroke-width="${y % 200 === 0 ? 1.4 : 0.8}" opacity="${y % 200 === 0 ? 0.55 : 0.35}"/>`,
    )
  }
  const safeName = escapeXml(campaignName.trim() || 'Новый кампейн')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000" role="img" aria-label="Карта мира">
  <rect width="1600" height="1000" fill="#f3ead7"/>
  <rect x="24" y="24" width="1552" height="952" rx="10" fill="none" stroke="#6d5a43" stroke-width="3"/>
  <rect x="38" y="38" width="1524" height="924" rx="6" fill="none" stroke="#ad9a7e" stroke-width="1" opacity="0.7"/>
  <g>
    ${gridLines.join('\n    ')}
  </g>
  <g fill="none" stroke="#6d5a43" stroke-width="1.5" opacity="0.8">
    <circle cx="1470" cy="170" r="52"/>
    <circle cx="1470" cy="170" r="36"/>
    <path d="M1470 98 V242 M1398 170 H1542"/>
    <path d="M1470 118 L1482 170 L1470 222 L1458 170 Z" fill="#7a2e2e" stroke="#6d5a43"/>
  </g>
  <text x="800" y="72" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="30" font-weight="bold" fill="#3a2c20">${safeName}</text>
  <text x="800" y="104" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="16" fill="#6b5843">Карта мира · 1600×1000 · временная заглушка</text>
  <text x="800" y="545" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="44" fill="#6b5843" opacity="0.55">Здесь начнётся ваша карта мира</text>
  <text x="800" y="588" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="20" fill="#6b5843" opacity="0.75">Закиньте файлы в maps/ и выберите их в «Управлении картами»</text>
</svg>
`
}

function validateExternalImageUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value !== value.trim()) return false
  if (!/^https?:\/\//i.test(value)) return false
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0
  } catch {
    return false
  }
}

function checkAllowedKeys(
  object: Record<string, unknown>,
  allowedKeys: readonly string[],
  where: string,
): void {
  for (const key of Object.keys(object)) {
    if (!allowedKeys.includes(key)) {
      throw studioError(`${where}: неизвестное поле «${key}».`)
    }
  }
}

async function validateCampaignPayload(
  raw: unknown,
  expectedId: string,
  campaignDir: string,
): Promise<Record<string, unknown>> {
  if (!isRecord(raw)) throw studioError('campaign.json должен быть объектом.')
  checkAllowedKeys(raw, CAMPAIGN_KEYS, 'campaign.json')
  if (raw.schemaVersion !== SCHEMA_VERSION) {
    throw studioError(`campaign.json: schemaVersion должно быть равно ${SCHEMA_VERSION}.`)
  }
  if (raw.id !== expectedId) {
    throw studioError(`campaign.json: id «${String(raw.id)}» не совпадает с ID кампейна «${expectedId}».`)
  }
  if (!isNonEmptyString(raw.name)) throw studioError('campaign.json: поле name должно быть непустой строкой.')
  if (!isNonEmptyString(raw.description)) {
    throw studioError('campaign.json: поле description должно быть непустой строкой.')
  }
  if (!isNonEmptyString(raw.startMapId)) {
    throw studioError('campaign.json: поле startMapId должно быть непустой строкой.')
  }
  if (!Array.isArray(raw.maps) || raw.maps.length === 0) {
    throw studioError('campaign.json: массив maps не должен быть пустым.')
  }

  const mapIds = new Set<string>()
  const seenMarkerIds = new Set<string>()
  const maps: Array<Record<string, unknown>> = []

  for (const candidate of raw.maps) {
    if (!isRecord(candidate)) throw studioError('Карта в maps должна быть объектом.')
    checkAllowedKeys(candidate, MAP_KEYS, `Карта «${String(candidate.id ?? '?')}»`)
    if (typeof candidate.id !== 'string' || !ID_PATTERN.test(candidate.id)) {
      throw studioError(`Карта «${String(candidate.id ?? '?')}»: id должен быть slug-идентификатором.`)
    }
    if (mapIds.has(candidate.id)) throw studioError(`Дублирующийся id карты «${candidate.id}».`)
    mapIds.add(candidate.id)
    maps.push(candidate)
  }

  for (const map of maps) {
    const mapId = map.id as string
    const where = `Карта «${mapId}»`
    if (!isNonEmptyString(map.name)) throw studioError(`${where}: поле name должно быть непустой строкой.`)
    if (typeof map.level !== 'string' || !MAP_LEVELS.includes(map.level as (typeof MAP_LEVELS)[number])) {
      throw studioError(`${where}: уровень должен быть одним из: ${MAP_LEVELS.join(', ')}.`)
    }
    if (map.parentId !== null) {
      if (!isNonEmptyString(map.parentId) || !ID_PATTERN.test(map.parentId)) {
        throw studioError(`${where}: parentId должен быть null или slug-идентификатором.`)
      }
    }
    if (!isPositiveInteger(map.width) || !isPositiveInteger(map.height)) {
      throw studioError(`${where}: width и height должны быть положительными целыми числами.`)
    }
    if (!isNonEmptyString(map.image)) throw studioError(`${where}: поле image должно быть непустой строкой.`)

    const absoluteImagePath = resolveRelativeAsset(campaignDir, map.image, where)
    const extension = path.extname(map.image).toLowerCase()
    if (!MAP_IMAGE_EXTENSIONS.has(extension)) {
      throw studioError(`${where}: неподдерживаемое расширение изображения «${extension || '(нет)'}».`)
    }
    if (!(await isRegularFile(absoluteImagePath))) {
      throw studioError(`${where}: файл изображения «${map.image}» не найден в папке кампейна.`)
    }
    if (extension === '.svg') {
      let dimensions: { width: number; height: number } | null
      try {
        dimensions = await readSvgDimensions(absoluteImagePath)
      } catch (error) {
        throw studioError(`${where}: не удалось прочитать SVG «${map.image}»: ${(error as Error).message}`)
      }
      if (!dimensions) {
        throw studioError(`${where}: у SVG «${map.image}» не удалось определить размеры (нужен viewBox или width/height).`)
      }
      if (
        Math.abs(dimensions.width - map.width) > 0.01 ||
        Math.abs(dimensions.height - map.height) > 0.01
      ) {
        throw studioError(
          `${where}: размеры SVG «${map.image}» (${dimensions.width}×${dimensions.height}) не совпадают с width/height карты (${map.width}×${map.height}).`,
        )
      }
    }

    if (!Array.isArray(map.markers)) throw studioError(`${where}: поле markers должно быть массивом.`)
    for (const candidateMarker of map.markers) {
      if (!isRecord(candidateMarker)) throw studioError(`${where}: метка должна быть объектом.`)
      checkAllowedKeys(candidateMarker, MARKER_KEYS, `${where} → метка`)
      const markerId = candidateMarker.id
      if (typeof markerId !== 'string' || !ID_PATTERN.test(markerId)) {
        throw studioError(`${where}: id метки должен быть slug-идентификатором.`)
      }
      const markerWhere = `${where} → метка «${markerId}»`
      if (seenMarkerIds.has(markerId)) {
        throw studioError(`${where}: дублирующийся id метки «${markerId}».`)
      }
      seenMarkerIds.add(markerId)

      if (!isNonEmptyString(candidateMarker.name)) throw studioError(`${markerWhere}: поле name обязательно.`)
      if (!isNonEmptyString(candidateMarker.shortDesc)) {
        throw studioError(`${markerWhere}: поле shortDesc обязательно.`)
      }
      if (!isNonEmptyString(candidateMarker.fullDesc)) {
        throw studioError(`${markerWhere}: поле fullDesc обязательно.`)
      }
      if (typeof candidateMarker.dmNotes !== 'string') {
        throw studioError(`${markerWhere}: поле dmNotes должно быть строкой.`)
      }
      if (typeof candidateMarker.hidden !== 'boolean') {
        throw studioError(`${markerWhere}: поле hidden должно быть boolean.`)
      }
      if (
        typeof candidateMarker.category !== 'string' ||
        !MARKER_CATEGORIES.includes(candidateMarker.category)
      ) {
        throw studioError(`${markerWhere}: недопустимая категория.`)
      }
      if (typeof candidateMarker.type !== 'string' || !MARKER_TYPES.includes(candidateMarker.type)) {
        throw studioError(`${markerWhere}: тип должен быть portal или poi.`)
      }
      if (
        !Array.isArray(candidateMarker.coords) ||
        candidateMarker.coords.length !== 2 ||
        !candidateMarker.coords.every(isFiniteNumber)
      ) {
        throw studioError(`${markerWhere}: coords должен быть массивом из двух чисел [y, x].`)
      }
      const [y, x] = candidateMarker.coords as [number, number]
      if (y < 0 || y > map.height || x < 0 || x > map.width) {
        throw studioError(
          `${markerWhere}: координаты [${y}, ${x}] выходят за границы изображения ${map.width}×${map.height}.`,
        )
      }

      const hasTarget = Object.hasOwn(candidateMarker, 'targetMapId')
      if (hasTarget) {
        const target = candidateMarker.targetMapId
        if (!isNonEmptyString(target)) {
          throw studioError(`${markerWhere}: targetMapId должен быть непустой строкой.`)
        }
        if (candidateMarker.type === 'poi') {
          throw studioError(`${markerWhere}: для type "poi" поле targetMapId запрещено.`)
        }
        if (target === mapId) {
          throw studioError(`${markerWhere}: targetMapId не может указывать на ту же карту.`)
        }
        if (!mapIds.has(target)) {
          throw studioError(`${markerWhere}: targetMapId «${target}» не существует в кампании.`)
        }
      }

      if (Object.hasOwn(candidateMarker, 'image')) {
        const markerImage = candidateMarker.image
        if (!isNonEmptyString(markerImage)) {
          throw studioError(`${markerWhere}: поле image должно быть непустой строкой.`)
        }
        if (/^https?:\/\//i.test(markerImage)) {
          if (!validateExternalImageUrl(markerImage)) {
            throw studioError(`${markerWhere}: некорректный внешний URL изображения.`)
          }
        } else {
          const assetPath = resolveRelativeAsset(campaignDir, markerImage, markerWhere)
          const markerExt = path.extname(markerImage).toLowerCase()
          if (!MARKER_IMAGE_EXTENSIONS.has(markerExt)) {
            throw studioError(`${markerWhere}: неподдерживаемое расширение изображения «${markerExt || '(нет)'}».`)
          }
          if (!(await isRegularFile(assetPath))) {
            throw studioError(`${markerWhere}: файл изображения «${markerImage}» не найден в папке кампейна.`)
          }
          if (markerExt === '.svg') {
            let dimensions: { width: number; height: number } | null
            try {
              dimensions = await readSvgDimensions(assetPath)
            } catch (error) {
              throw studioError(`${markerWhere}: не удалось прочитать SVG «${markerImage}»: ${(error as Error).message}`)
            }
            if (!dimensions) {
              throw studioError(`${markerWhere}: у SVG «${markerImage}» не удалось определить размеры.`)
            }
          }
        }
      }
    }
  }

  // Иерархия: ровно один корень world = startMapId, существующие родители,
  // уровень родителя не глубже ребёнка, без циклов.
  const mapsById = new Map(maps.map((map) => [map.id as string, map]))
  const roots = maps.filter((map) => map.parentId === null)
  if (roots.length !== 1) {
    throw studioError(`В кампании должна быть ровно одна корневая карта с parentId: null (найдено ${roots.length}).`)
  }
  const root = roots[0]
  if (root.level !== 'world') throw studioError('Корневая карта (parentId: null) должна иметь level "world".')
  if (raw.startMapId !== root.id) {
    throw studioError('startMapId должен совпадать с id корневой карты мира.')
  }

  for (const map of maps) {
    if (map.parentId === null) continue
    const parentId = map.parentId as string
    const mapId = map.id as string
    if (parentId === mapId) throw studioError(`Карта «${mapId}» не может быть родителем самой себе.`)
    const parent = mapsById.get(parentId)
    if (!parent) throw studioError(`Карта «${mapId}»: родительская карта «${parentId}» не найдена.`)
    if (map.level === 'world') throw studioError(`Карта «${mapId}» уровня world не может иметь parentId.`)
    if (LEVEL_RANK[parent.level as string] > LEVEL_RANK[map.level as string]) {
      throw studioError(
        `Карта «${mapId}»: уровень родителя «${String(parent.level)}» глубже уровня карты «${String(map.level)}».`,
      )
    }
  }

  const visiting = new Set<string>()
  const visited = new Set<string>()
  const hasCycle = (mapId: string): boolean => {
    if (visiting.has(mapId)) return true
    if (visited.has(mapId)) return false
    visiting.add(mapId)
    const map = mapsById.get(mapId)
    const parentId = map?.parentId
    if (typeof parentId === 'string' && mapsById.has(parentId) && hasCycle(parentId)) return true
    visiting.delete(mapId)
    visited.add(mapId)
    return false
  }
  for (const mapId of mapsById.keys()) {
    if (hasCycle(mapId)) throw studioError('Обнаружен цикл в иерархии parentId карт.')
  }

  return raw
}

async function readCampaignIndex(indexPath: string): Promise<Record<string, unknown>> {
  const index = await readJsonFile(indexPath, 'public/campaigns/index.json')
  if (!isRecord(index) || !Array.isArray(index.campaigns)) {
    throw studioError('public/campaigns/index.json имеет неожиданный формат.', 500)
  }
  if (index.schemaVersion !== SCHEMA_VERSION || typeof index.defaultCampaignId !== 'string') {
    throw studioError('public/campaigns/index.json имеет неожиданный формат.', 500)
  }
  return index
}

async function createCampaign(
  req: IncomingMessage,
  res: ServerResponse,
  campaignsDir: string,
): Promise<void> {
  const body = await readJsonBody(req)
  if (!isRecord(body)) throw studioError('Ожидается JSON-объект { id, name, description }.')
  const { id, name, description } = body

  if (
    typeof id !== 'string' ||
    id.length === 0 ||
    id.length > MAX_CAMPAIGN_ID_LENGTH ||
    !ID_PATTERN.test(id)
  ) {
    throw studioError('Некорректный ID кампейна: допустим slug из строчных латинских букв, цифр, «_» и «-».')
  }
  if (!isNonEmptyString(name)) throw studioError('Введите название кампейна.')
  if (name.trim().length > 120) throw studioError('Название кампейна слишком длинное (максимум 120 символов).')
  if (!isNonEmptyString(description)) throw studioError('Введите описание кампейна.')
  if (description.trim().length > 2000) {
    throw studioError('Описание кампейна слишком длинное (максимум 2000 символов).')
  }

  const campDir = resolveCampaignDir(campaignsDir, id)
  const indexPath = path.join(campaignsDir, 'index.json')
  const index = await readCampaignIndex(indexPath)
  const entries = index.campaigns as unknown[]
  if (entries.some((entry) => isRecord(entry) && entry.id === id)) {
    throw studioError(`Кампейн с ID «${id}» уже существует в реестре.`, 409)
  }
  if (await pathExists(campDir)) {
    throw studioError(`Папка кампейна с ID «${id}» уже существует.`, 409)
  }

  const cleanName = name.trim()
  const cleanDescription = description.trim()
  const campaign = {
    schemaVersion: SCHEMA_VERSION,
    id,
    name: cleanName,
    description: cleanDescription,
    startMapId: 'world',
    maps: [
      {
        id: 'world',
        name: 'Мир',
        level: 'world',
        parentId: null,
        image: 'maps/world.svg',
        width: 1600,
        height: 1000,
        markers: [],
      },
    ],
  }

  let createdDir = false
  try {
    await mkdir(campDir)
    createdDir = true
    await mkdir(path.join(campDir, 'maps'))
    await mkdir(path.join(campDir, 'images'))
    await writeFile(path.join(campDir, 'maps', 'world.svg'), buildPlaceholderWorldSvg(cleanName), 'utf8')
    await writeFile(path.join(campDir, 'assets.json'), '[]\n', 'utf8')
    await atomicWriteFile(
      path.join(campDir, 'campaign.json'),
      `${JSON.stringify(campaign, null, 2)}\n`,
    )

    const nextIndex = {
      ...index,
      campaigns: [...entries, { id, name: cleanName, description: cleanDescription }],
    }
    await atomicWriteFile(indexPath, `${JSON.stringify(nextIndex, null, 2)}\n`)
  } catch (error) {
    if (createdDir) await rm(campDir, { recursive: true, force: true })
    throw error
  }

  sendJson(res, 201, { ok: true, campaign })
}

async function scanCampaign(
  res: ServerResponse,
  campaignsDir: string,
  campaignId: string,
): Promise<void> {
  const campDir = resolveCampaignDir(campaignsDir, campaignId)
  if (!(await isRegularFile(path.join(campDir, 'campaign.json')))) {
    throw studioError(`Кампейн «${campaignId}» не найден.`, 404)
  }
  const maps = await scanImageFolder(
    path.join(campDir, 'maps'),
    campDir,
    SCAN_IMAGE_EXTENSIONS,
  )
  const images = await scanImageFolder(
    path.join(campDir, 'images'),
    campDir,
    SCAN_IMAGE_EXTENSIONS,
  )
  await atomicWriteFile(path.join(campDir, 'assets.json'), `${JSON.stringify(images, null, 2)}\n`)
  sendJson(res, 200, { ok: true, maps, images })
}

async function deleteCampaign(
  res: ServerResponse,
  campaignsDir: string,
  campaignId: string,
): Promise<void> {
  const campDir = resolveCampaignDir(campaignsDir, campaignId)
  const indexPath = path.join(campaignsDir, 'index.json')
  const originalIndexText = await readFile(indexPath, 'utf8')
  const index = await readCampaignIndex(indexPath)
  const rawEntries = index.campaigns as unknown[]
  const entries = rawEntries.filter(isRecord)

  if (!entries.some((entry) => entry.id === campaignId)) {
    throw studioError(`Кампейн «${campaignId}» не найден в реестре.`, 404)
  }
  if (entries.length <= 1) {
    throw studioError('Нельзя удалить последний оставшийся кампейн: в реестре должен остаться хотя бы один.', 409)
  }
  if (!(await pathExists(campDir))) {
    throw studioError(`Папка кампейна «${campaignId}» не найдена на диске.`, 404)
  }

  const remainingEntries = entries.filter((entry) => entry.id !== campaignId)
  const remainingCampaignIds = remainingEntries
    .map((entry) => entry.id)
    .filter((id): id is string => typeof id === 'string')
  if (remainingCampaignIds.length === 0) {
    throw studioError('Нельзя удалить последний оставшийся кампейн: в реестре должен остаться хотя бы один.', 409)
  }

  let nextDefaultCampaignId =
    typeof index.defaultCampaignId === 'string' ? index.defaultCampaignId : ''
  if (
    nextDefaultCampaignId === campaignId ||
    !remainingCampaignIds.includes(nextDefaultCampaignId)
  ) {
    nextDefaultCampaignId = remainingCampaignIds[0]
  }

  const nextIndex = {
    ...index,
    defaultCampaignId: nextDefaultCampaignId,
    campaigns: rawEntries.filter(
      (entry) => !(isRecord(entry) && entry.id === campaignId),
    ),
  }

  const nextIndexText = `${JSON.stringify(nextIndex, null, 2)}\n`

  // Сначала убираем папку в скрытый trash рядом с кампейнами, затем атомарно
  // обновляем index.json и только после этого безвозвратно удаляем trash.
  // Если запись index.json не удалась — возвращаем папку на место.
  const trashPath = path.join(
    campaignsDir,
    `.deleting-${campaignId}-${process.pid}-${Date.now()}-${randomBytes(4).toString('hex')}`,
  )
  let movedToTrash = false
  try {
    await rename(campDir, trashPath)
    movedToTrash = true
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    const renameLocked =
      code === 'EPERM' || code === 'EACCES' || code === 'EBUSY' || code === 'ENOTEMPTY'
    if (!renameLocked) throw error

    // Windows + Vite watcher: rename наблюдаемой папки может вернуть EPERM,
    // хотя файлы внутри не заблокированы и rm(..., { recursive: true }) работает.
    // В этом случае пишем индекс атомарно и удаляем папку напрямую; при ошибке
    // удаления возвращаем исходный index.json.
    await atomicWriteFile(indexPath, nextIndexText)
    try {
      await rm(campDir, { recursive: true, force: true })
    } catch (removeError) {
      try {
        await atomicWriteFile(indexPath, originalIndexText)
      } catch {
        // Не удалось откатить index.json — пробрасываем исходную ошибку удаления.
      }
      throw removeError
    }
    sendJson(res, 200, {
      ok: true,
      deletedCampaignId: campaignId,
      defaultCampaignId: nextDefaultCampaignId,
      remainingCampaignIds,
    })
    return
  }

  try {
    await atomicWriteFile(indexPath, nextIndexText)
  } catch (error) {
    if (movedToTrash && !(await pathExists(campDir))) {
      try {
        await rename(trashPath, campDir)
      } catch {
        // Не удалось вернуть папку из trash — пробрасываем исходную ошибку.
      }
    }
    throw error
  }

  try {
    await rm(trashPath, { recursive: true, force: true })
  } catch {
    // index.json уже обновлён; скрытая папка .deleting-* не попадёт в реестр.
  }

  sendJson(res, 200, {
    ok: true,
    deletedCampaignId: campaignId,
    defaultCampaignId: nextDefaultCampaignId,
    remainingCampaignIds,
  })
}

async function saveCampaign(
  req: IncomingMessage,
  res: ServerResponse,
  campaignsDir: string,
  campaignId: string,
): Promise<void> {
  const campDir = resolveCampaignDir(campaignsDir, campaignId)
  if (!(await isRegularFile(path.join(campDir, 'campaign.json')))) {
    throw studioError(`Кампейн «${campaignId}» не найден.`, 404)
  }
  const body = await readJsonBody(req)
  const campaign = await validateCampaignPayload(body, campaignId, campDir)
  await atomicWriteFile(
    path.join(campDir, 'campaign.json'),
    `${JSON.stringify(campaign, null, 2)}\n`,
  )
  sendJson(res, 200, { ok: true, campaign })
}

async function handleStudioRequest(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  campaignsDir: string,
): Promise<void> {
  if (pathname === `${PREFIX}/ping`) {
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, error: 'Метод не поддерживается.' })
      return
    }
    sendJson(res, 200, { ok: true })
    return
  }

  if (pathname === `${PREFIX}/journal`) {
    if (req.method !== 'PUT') {
      sendJson(res, 405, { ok: false, error: 'Метод не поддерживается.' })
      return
    }

    const host = req.headers.host ?? ''
    if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)
        || req.headers.origin !== `http://${host}`) {
      throw studioError('Публикация дневника доступна на локальном dev-сервере.', 403)
    }

    const parsed = publicJournalSchema.safeParse(await readJsonBody(req))
    if (!parsed.success) throw studioError('Некорректный формат открытых досье.')
    await atomicWriteFile(
      path.resolve(campaignsDir, '..', publicJournalPath),
      `${JSON.stringify(parsed.data, null, 2)}\n`,
    )
    sendJson(res, 200, { ok: true })
    return
  }

  if (pathname === `${PREFIX}/campaigns`) {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Метод не поддерживается.' })
      return
    }
    await createCampaign(req, res, campaignsDir)
    return
  }

  const campaignMatch = pathname.match(/^\/__local-studio\/campaigns\/([^/]+)$/)
  if (campaignMatch) {
    if (req.method !== 'DELETE') {
      sendJson(res, 405, { ok: false, error: 'Метод не поддерживается.' })
      return
    }
    await deleteCampaign(res, campaignsDir, campaignMatch[1])
    return
  }

  const match = pathname.match(/^\/__local-studio\/campaigns\/([^/]+)\/(scan|save)$/)
  if (!match) {
    sendJson(res, 404, { ok: false, error: 'Неизвестный эндпоинт локальной студии.' })
    return
  }

  const campaignId = match[1]
  const action = match[2]
  if (action === 'scan') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Метод не поддерживается.' })
      return
    }
    await scanCampaign(res, campaignsDir, campaignId)
    return
  }

  if (req.method !== 'PUT') {
    sendJson(res, 405, { ok: false, error: 'Метод не поддерживается.' })
    return
  }
  await saveCampaign(req, res, campaignsDir, campaignId)
}

function extractPathname(rawUrl: string | undefined): string {
  try {
    return new URL(rawUrl ?? '/', 'http://localhost').pathname
  } catch {
    return ''
  }
}

export function localStudioPlugin(env: Record<string, string>): Plugin {
  let campaignsDir = ''
  let logger: ViteDevServer['config']['logger'] | null = null

  return {
    name: 'vite-plugin-local-studio',
    // Только dev-сервер: vite build и vite preview не активируют плагин.
    apply: 'serve',
    configResolved(config) {
      campaignsDir = path.resolve(config.root, config.publicDir, 'campaigns')
      logger = config.logger
    },
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        const pathname = extractPathname(req.url)
        if (!pathname.startsWith(PREFIX)) {
          next()
          return
        }
        const run = async () => {
          if (pathname !== `${PREFIX}/ping` && !await activeSession(req.headers.cookie ?? '', env.MASTER_SESSION_SECRET)) {
            throw studioError('Войдите в режим Мастера.', 401)
          }
          await handleStudioRequest(req, res, pathname, campaignsDir)
        }
        void run().catch((error: unknown) => {
          const statusCode =
            error instanceof Error && typeof (error as StudioError).statusCode === 'number'
              ? ((error as StudioError).statusCode as number)
              : 500
          const message = error instanceof Error ? error.message : 'Внутренняя ошибка локальной студии.'
          if (statusCode >= 500) {
            logger?.error(`[local-studio] ${message}`, {
              error: error instanceof Error ? error : new Error(String(error)),
            })
          }
          sendJson(res, statusCode, { ok: false, error: message })
        })
      })
    },
  }
}
