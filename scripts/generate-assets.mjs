#!/usr/bin/env node
/**
 * Авто-индексатор изображений кампейнов.
 *
 * Проходит по всем папкам кампейнов в public/campaigns/<campaign-id>/ (там, где есть
 * campaign.json), рекурсивно собирает файлы изображений из папки images/ и пишет
 * отсортированный список относительных POSIX-путей в assets.json этого кампейна.
 *
 * Формат assets.json — JSON-массив строк, например:
 *   ["images/castle.svg", "images/npc/guard.png", "images/tavern.svg"]
 *
 * Скрипт не использует внешние зависимости и работает в Windows/Linux/macOS.
 */
import { readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = resolve(SCRIPT_DIR, '..')
const CAMPAIGNS_DIR = join(PROJECT_ROOT, 'public', 'campaigns')
const JOURNAL_DIR = join(PROJECT_ROOT, 'public', 'journal')

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'])

/** Проверяет, что путь существует и является обычным файлом (симлинки не разыменовываем). */
async function isRegularFile(path) {
  try {
    const info = await stat(path)
    return info.isFile()
  } catch {
    return false
  }
}

/** Рекурсивно собирает пути изображений относительно папки кампейна (POSIX). */
async function collectImages(imagesDir, galleryDir) {
  const collected = []

  async function walk(currentDir) {
    let entries
    try {
      entries = await readdir(currentDir, { withFileTypes: true })
    } catch (error) {
      if (currentDir === imagesDir && error?.code === 'ENOENT') return
      throw error
    }

    for (const entry of entries) {
      // Скрытые файлы/папки (.gitkeep, .DS_Store и т.п.) и симлинки пропускаем.
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue

      const fullPath = join(currentDir, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath)
        continue
      }
      if (!entry.isFile()) continue

      const extension = extname(entry.name).toLowerCase()
      if (!IMAGE_EXTENSIONS.has(extension)) continue

      const relativePath = relative(galleryDir, fullPath).split(sep).join('/')
      collected.push(relativePath)
    }
  }

  await walk(imagesDir)
  // Детерминированный порядок независимо от файловой системы.
  collected.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return collected
}

async function main() {
  const portraits = (await collectImages(join(JOURNAL_DIR, 'portraits'), JOURNAL_DIR))
    .filter((path) => path.length <= 512 && !/[\\\p{Cc}]/u.test(path))
  await writeFile(join(JOURNAL_DIR, 'portraits.json'), `${JSON.stringify(portraits, null, 2)}\n`, 'utf8')
  console.log(`[assets] Дневник: ${portraits.length} портретов`)

  let campaignEntries
  try {
    campaignEntries = await readdir(CAMPAIGNS_DIR, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') {
      console.warn(`[assets] Папка ${CAMPAIGNS_DIR} не найдена — индексировать нечего.`)
      return
    }
    throw error
  }

  const campaignDirs = campaignEntries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort()

  let campaignsProcessed = 0
  let totalImages = 0

  for (const campaignId of campaignDirs) {
    const campaignDir = join(CAMPAIGNS_DIR, campaignId)
    if (!(await isRegularFile(join(campaignDir, 'campaign.json')))) continue

    const images = await collectImages(join(campaignDir, 'images'), campaignDir)
    const assetsPath = join(campaignDir, 'assets.json')
    const payload = `${JSON.stringify(images, null, 2)}\n`
    await writeFile(assetsPath, payload, 'utf8')

    campaignsProcessed += 1
    totalImages += images.length
    console.log(
      `[assets] ${campaignId}: ${images.length} → public/campaigns/${campaignId}/assets.json`,
    )
  }

  console.log(
    `[assets] Готово: кампейнов=${campaignsProcessed}, изображений=${totalImages}.`,
  )
}

main().catch((error) => {
  console.error('[assets] Ошибка индексации изображений:', error)
  process.exitCode = 1
})
