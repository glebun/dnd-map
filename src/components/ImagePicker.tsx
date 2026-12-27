import { useEffect, useId, useMemo, useState } from 'react'
import type { KeyboardEvent, ReactElement } from 'react'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ImageOff,
  Images,
  Link as LinkIcon,
  LoaderCircle,
  RotateCcw,
  Search,
  SearchX,
  X,
} from 'lucide-react'
import { UI_TEXT } from '../content/uiText'
import {
  campaignAssetsUrl,
  campaignMarkerImageUrl,
  isExternalImageUrl,
  withCacheVersion,
} from '../utils/campaignUrls'
import { formatCountTemplate } from '../utils/searchMarkers'

export interface ImagePickerProps {
  campaignId: string
  /** Текущее значение поля image у метки ('' — без изображения). */
  selectedImage: string
  /** Пустая строка очищает поле image. */
  onSelect: (image: string) => void
  /** Вызывается по кнопке «Свернуть галерею» (крестик/стрелка в шапке). */
  onClose?: () => void
  /** Увеличивается после «Обновить файлы»: перезагружает assets.json и превью без F5. */
  refreshKey?: number
}

type AssetsStatus = 'loading' | 'ready' | 'error'

function fileNameOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index >= 0 ? path.slice(index + 1) : path
}

function normalizeQuery(value: string): string {
  return value.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').trim()
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string' && item.length > 0)
}

/**
 * Галерея изображений кампейна. Загружает assets.json, сформированный
 * scripts/generate-assets.mjs, фильтрует превью по имени файла и позволяет
 * выбрать локальный файл или внешний http(s)-URL.
 */
export function ImagePicker({
  campaignId,
  selectedImage,
  onSelect,
  onClose,
  refreshKey = 0,
}: ImagePickerProps): ReactElement {
  const searchId = useId()
  const manualInputId = useId()

  const [status, setStatus] = useState<AssetsStatus>('loading')
  const [assets, setAssets] = useState<string[]>([])
  const [errorText, setErrorText] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [manualOpen, setManualOpen] = useState(false)
  const [manualUrl, setManualUrl] = useState(() =>
    selectedImage && isExternalImageUrl(selectedImage) ? selectedImage : '',
  )
  const [manualError, setManualError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    setStatus('loading')
    setErrorText(null)

    const load = async (): Promise<void> => {
      try {
        const response = await fetch(campaignAssetsUrl(campaignId), {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        })
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }
        const data: unknown = await response.json()
        if (!isStringArray(data)) {
          throw new Error('assets.json не является списком путей')
        }
        if (!active) return
        setAssets(data)
        setStatus('ready')
      } catch (error) {
        if (!active || controller.signal.aborted) return
        const detail = error instanceof Error && error.message ? error.message : ''
        setErrorText(detail ? `${UI_TEXT.galleryErrorHint} (${detail})` : UI_TEXT.galleryErrorHint)
        setStatus('error')
      }
    }

    void load()
    return () => {
      active = false
      controller.abort()
    }
  }, [campaignId, attempt, refreshKey])

  const normalizedQuery = normalizeQuery(query)
  const filteredAssets = useMemo(() => {
    if (normalizedQuery.length === 0) return assets
    return assets.filter((path) => normalizeQuery(path).includes(normalizedQuery))
  }, [assets, normalizedQuery])

  const isExternalSelected = selectedImage.length > 0 && isExternalImageUrl(selectedImage)
  const foundText = formatCountTemplate(
    UI_TEXT.galleryFoundCount,
    normalizedQuery.length > 0 ? filteredAssets.length : assets.length,
  )

  function selectAsset(path: string): void {
    setManualError(null)
    onSelect(path)
  }

  function handleApplyManual(): void {
    const trimmed = manualUrl.trim()
    if (!isExternalImageUrl(trimmed)) {
      setManualError(UI_TEXT.galleryManualInvalid)
      return
    }
    setManualError(null)
    onSelect(trimmed)
  }

  function handleManualKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter') return
    event.preventDefault()
    handleApplyManual()
  }

  function handleRetry(): void {
    setAttempt((value) => value + 1)
  }

  return (
    <section
      aria-label={UI_TEXT.galleryTitle}
      className="rounded-xl border border-[#b38b52]/45 bg-[#17110c]/75 p-3 shadow-inner"
    >
      {/* Шапка галереи */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-[#e3bd72]/40 bg-[#2a1d12] text-[#e3bd72]">
            <Images aria-hidden="true" className="size-3.5" />
          </span>
          <h3 className="truncate font-display text-[22px] leading-tight font-bold text-[#f5e3c2]">
            {UI_TEXT.galleryTitle}
          </h3>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={UI_TEXT.galleryClose}
            title={UI_TEXT.galleryClose}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#bfa888] transition-colors hover:bg-[#3a291b] hover:text-[#f7e7c9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72]"
          >
            <ChevronUp aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>

      {/* Поиск по имени файла */}
      <div className="relative mt-2.5">
        <label htmlFor={searchId} className="sr-only">
          {UI_TEXT.gallerySearchAria}
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[#b79a72]"
        />
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={UI_TEXT.gallerySearchPlaceholder}
          aria-label={UI_TEXT.gallerySearchAria}
          autoComplete="off"
          spellCheck={false}
          className="h-9 w-full rounded-lg border border-[#8f6f47]/45 bg-[#120e0a]/85 pr-8 pl-8 text-xs text-[#f4ead7] outline-none transition-colors placeholder:text-[#bfa888]/55 focus:border-[#e3bd72]/75 focus:ring-1 focus:ring-[#e3bd72]/30"
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={UI_TEXT.clearSearch}
            title={UI_TEXT.clearSearch}
            className="absolute top-1/2 right-1.5 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[#bfa888] transition-colors hover:bg-[#e3bd72]/12 hover:text-[#f7dfae] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#e3bd72]"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        )}
      </div>

      {status === 'ready' && (
        <p className="mt-1.5 text-[11px] text-[#9d876b]">{foundText}</p>
      )}

      {/* Содержимое: загрузка / ошибка / пустые состояния / сетка превью */}
      <div className="dnd-scroll mt-2 max-h-[300px] min-h-[118px] overflow-y-auto pr-1">
        {status === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex h-[118px] flex-col items-center justify-center gap-2 text-xs text-[#b29c7f]"
          >
            <LoaderCircle aria-hidden="true" className="size-5 animate-spin text-[#dfb877]" />
            <span>{UI_TEXT.galleryLoading}</span>
          </div>
        )}

        {status === 'error' && (
          <div
            role="alert"
            className="flex min-h-[118px] flex-col items-center justify-center gap-2 rounded-lg border border-[#8e4a3d]/45 bg-[#22160f]/70 p-3 text-center"
          >
            <AlertTriangle aria-hidden="true" className="size-5 text-[#f0a584]" />
            <p className="text-sm font-semibold text-[#f5dfc0]">{UI_TEXT.galleryErrorTitle}</p>
            <p className="max-w-[360px] text-[11px] leading-relaxed break-words text-[#b29c7f]">
              {errorText ?? UI_TEXT.galleryErrorHint}
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#8d7050]/65 bg-[#2b1d13]/80 px-3 py-1.5 text-xs font-medium text-[#f2e1c2] transition-colors hover:border-[#c9a46a]/80 hover:bg-[#3a291b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72]"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              {UI_TEXT.galleryRetry}
            </button>
          </div>
        )}

        {status === 'ready' && assets.length === 0 && (
          <div className="flex min-h-[118px] flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#8f6f47]/40 bg-[#120e0a]/45 p-4 text-center">
            <ImageOff aria-hidden="true" className="size-6 text-[#c9a46a]" />
            <p className="font-display text-[20px] leading-tight font-semibold text-[#f1dfbf]">
              {UI_TEXT.galleryEmpty}
            </p>
            <p className="max-w-[380px] text-[11px] leading-relaxed text-[#ad977a]">
              {UI_TEXT.galleryEmptyHint}
            </p>
          </div>
        )}

        {status === 'ready' && assets.length > 0 && filteredAssets.length === 0 && (
          <div className="flex min-h-[118px] flex-col items-center justify-center gap-1.5 p-4 text-center">
            <SearchX aria-hidden="true" className="size-6 text-[#c9a46a]" />
            <p className="font-display text-[20px] leading-tight font-semibold text-[#f1dfbf]">
              {UI_TEXT.galleryNotFound}
            </p>
            <p className="text-xs text-[#ad977a]">{UI_TEXT.galleryNotFoundHint}</p>
          </div>
        )}

        {status === 'ready' && filteredAssets.length > 0 && (
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {filteredAssets.map((path) => {
              const isSelected = selectedImage === path
              const url = withCacheVersion(campaignMarkerImageUrl(campaignId, path), refreshKey)
              const fileName = fileNameOf(path)
              return (
                <li key={path}>
                  <button
                    type="button"
                    onClick={() => selectAsset(path)}
                    aria-pressed={isSelected}
                    aria-label={fileName}
                    title={path}
                    className={`group flex w-full cursor-pointer flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72] ${
                      isSelected
                        ? 'border-[#e3bd72] bg-[#2a1d12] ring-2 ring-[#e3bd72]/65'
                        : 'border-[#8f6f47]/45 bg-[#1d150f]/70 hover:border-[#c9a46a]/80 hover:bg-[#2a1d12]/70'
                    }`}
                  >
                    <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-md border border-[#4e3a28]/70 bg-[#120e0a]">
                      {url ? (
                        <img
                          src={url}
                          alt={fileName}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-[#8e7659]">
                          <ImageOff aria-hidden="true" className="size-5" />
                        </span>
                      )}
                      {isSelected && (
                        <span
                          title={UI_TEXT.gallerySelected}
                          className="absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full border border-[#f7dba2] bg-[#e3bd72] text-[#23160a] shadow-md"
                        >
                          <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
                        </span>
                      )}
                    </span>
                    <span
                      className={`block truncate px-0.5 text-[11px] font-medium ${
                        isSelected ? 'text-[#f3d694]' : 'text-[#d6c2a2] group-hover:text-[#f7e7c9]'
                      }`}
                    >
                      {fileName}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* Очистка изображения */}
      <button
        type="button"
        onClick={() => selectAsset('')}
        aria-pressed={selectedImage.length === 0}
        className={`mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72] ${
          selectedImage.length === 0
            ? 'border-[#e3bd72]/65 bg-[#e3bd72]/12 text-[#f3d694]'
            : 'border-[#8f6f47]/45 bg-[#1d150f] text-[#d0b994] hover:border-[#c9a46a]/80 hover:bg-[#2b1d13] hover:text-[#f3d694]'
        }`}
      >
        <ImageOff aria-hidden="true" className="size-3.5" />
        {UI_TEXT.galleryNoImage}
      </button>

      {/* Ручной ввод внешней ссылки */}
      <div className="mt-3 border-t border-[#8f6f47]/30 pt-2.5">
        <button
          type="button"
          onClick={() => {
            setManualOpen((value) => !value)
            setManualError(null)
          }}
          aria-expanded={manualOpen}
          aria-controls={manualInputId}
          className="inline-flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-1 text-left text-xs font-medium text-[#c9b393] transition-colors hover:text-[#f7e7c9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e3bd72]"
        >
          <span className="inline-flex items-center gap-2">
            <LinkIcon aria-hidden="true" className="size-3.5 text-[#d9b36e]" />
            {UI_TEXT.galleryManualToggle}
            {isExternalSelected && (
              <span className="rounded-full border border-[#e3bd72]/45 bg-[#e3bd72]/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.08em] text-[#efd190] uppercase">
                {UI_TEXT.externalBadge}
              </span>
            )}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`size-4 shrink-0 text-[#a58c6a] transition-transform duration-200 ${manualOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {manualOpen && (
          <div id={manualInputId} className="mt-2 space-y-2">
            <label htmlFor={`${manualInputId}-input`} className="block text-[11px] text-[#b79a72]">
              {UI_TEXT.galleryManualLabel}
            </label>
            <div className="flex flex-wrap items-stretch gap-2">
              <input
                id={`${manualInputId}-input`}
                type="url"
                inputMode="url"
                value={manualUrl}
                onChange={(event) => {
                  setManualUrl(event.target.value)
                  setManualError(null)
                }}
                onKeyDown={handleManualKeyDown}
                placeholder={UI_TEXT.galleryManualPlaceholder}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(manualError)}
                className={`h-9 min-w-[180px] flex-1 rounded-lg border bg-[#120e0a]/85 px-3 text-xs text-[#f4ead7] outline-none transition-colors placeholder:text-[#bfa888]/45 focus:border-[#e3bd72]/75 focus:ring-1 focus:ring-[#e3bd72]/30 ${
                  manualError ? 'border-[#c56f58]/80' : 'border-[#8f6f47]/45'
                }`}
              />
              <button
                type="button"
                onClick={handleApplyManual}
                className="sidebar-cta inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#f2d391]/55 px-3.5 py-2 text-xs font-bold text-[#26180b] transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7dba2] active:scale-[0.99]"
              >
                <Check aria-hidden="true" className="size-3.5" />
                {UI_TEXT.galleryManualApply}
              </button>
            </div>
            {manualError && (
              <p role="alert" className="text-xs text-[#f0a58c]">
                {manualError}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
