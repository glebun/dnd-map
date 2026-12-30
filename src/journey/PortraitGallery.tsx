import { useEffect, useState } from 'react'
import { ImageOff, Images } from 'lucide-react'
import { portraitGalleryPath, portraitGallerySchema } from './journalData'

function portraitUrl(path: string) {
  return `${import.meta.env.BASE_URL}journal/${path.split('/').map(encodeURIComponent).join('/')}`
}

export function CharacterPortrait({ name, path, large = false }: { name: string; path?: string; large?: boolean }) {
  const [failedPath, setFailedPath] = useState<string>()
  return (
    <span className={`journey-monogram${large ? ' journey-monogram--large' : ''}${path ? ' journey-monogram--portrait' : ''}`} aria-hidden="true">
      {path && path !== failedPath
        ? <img src={portraitUrl(path)} alt="" loading={large ? 'eager' : 'lazy'} onError={() => setFailedPath(path)} />
        : name.slice(0, 1)}
    </span>
  )
}

export default function PortraitGallery({ selected, onSelect }: {
  selected?: string
  onSelect: (path?: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<string[] | null>(null)
  const [error, setError] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!open || items !== null) return
    const controller = new AbortController()
    void fetch(`${import.meta.env.BASE_URL}${portraitGalleryPath}`, { cache: 'no-cache', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Галерея недоступна')
        return portraitGallerySchema.parse(await response.json())
      })
      .then(setItems)
      .catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [open, items])

  const files = items?.filter((item) => item.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')))

  return (
    <fieldset className="journey-portrait-picker">
      <legend>Портрет</legend>
      <div className="journey-actions">
        <CharacterPortrait name="?" path={selected} />
        <button className="journey-button" type="button" aria-expanded={open} aria-controls="journal-portrait-gallery"
          onClick={() => { setOpen(!open); setError(false) }}>
          <Images size={17} /> {open ? 'Свернуть галерею' : 'Выбрать портрет'}
        </button>
        {selected && <button className="journey-button" type="button" onClick={() => onSelect(undefined)}><ImageOff size={17} /> Убрать портрет</button>}
      </div>
      {open && <div id="journal-portrait-gallery" className="journey-portrait-options">
        {error ? <p role="alert">Галерея недоступна. Сверните и откройте её снова.</p>
          : !files ? <p role="status">Загрузка портретов…</p>
            : items?.length === 0 ? <p>Портреты появятся после добавления файлов в папку дневника и сборки сайта.</p>
              : <>
                <input type="search" aria-label="Поиск портретов" placeholder="Поиск по имени файла" value={query} onChange={(event) => setQuery(event.target.value)} />
                {files.length ? <ul>
                  {files.map((path) => {
                    const name = path.slice('portraits/'.length)
                    return <li key={path}>
                      <button type="button" aria-pressed={selected === path} onClick={() => { onSelect(path); setOpen(false) }}>
                        <img src={portraitUrl(path)} loading="lazy" alt="" /><span>{name}</span>
                      </button>
                    </li>
                  })}
                </ul> : <p>Портреты по этому запросу не найдены.</p>}
              </>}
      </div>}
    </fieldset>
  )
}
