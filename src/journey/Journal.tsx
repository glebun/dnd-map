import { useEffect, useRef, useState } from 'react'
import { BookOpen, Download, Eye, EyeOff, FilePlus2, MapPin, Pencil, Search, Shield } from 'lucide-react'
import { characterSchema, draftsSchema, draftSchema, journalDraftKey, publicJournalPath, publicJournalSchema } from './journalData'
import type { Character, CharacterDraft } from './journalData'
import { useMasterMode } from './masterContext'
import PortraitGallery, { CharacterPortrait } from './PortraitGallery'

function loadDrafts(): CharacterDraft[] {
  try {
    return draftsSchema.parse(JSON.parse(localStorage.getItem(journalDraftKey) ?? '[]'))
  } catch {
    return []
  }
}

function toDraft(character: Character): CharacterDraft {
  return { ...character, notes: '', visible: true }
}

function localStudioAvailable() {
  return import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
}

function Editor({ initial, save, cancel }: {
  initial: CharacterDraft
  save: (character: CharacterDraft) => void
  cancel: () => void
}) {
  const [form, setForm] = useState(initial)
  const [message, setMessage] = useState('')
  const notesRef = useRef<HTMLTextAreaElement>(null)
  function copySelection() {
    const field = notesRef.current
    if (!field) return
    const text = (field.selectionStart === field.selectionEnd
      ? field.value
      : field.value.slice(field.selectionStart, field.selectionEnd)).trim()
    if (!text) return
    const description = [form.description.trim(), text].filter(Boolean).join('\n\n')
    if (description.length > 6000) {
      setMessage('В открытом досье может быть не более 6000 символов.')
      return
    }
    setForm({ ...form, description })
    setMessage('Текст добавлен в открытое описание. Проверьте его перед публикацией.')
  }

  return (
    <form className="journey-editor" onSubmit={(event) => {
      event.preventDefault()
      const result = draftSchema.safeParse(form)
      if (result.success) save(result.data)
      else setMessage('Укажите имя и роль персонажа и проверьте длину полей.')
    }}>
      <h2>{initial.name ? 'Редактировать досье' : 'Новый персонаж'}</h2>
      <div className="journey-fields">
        <label>Имя<input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>Роль<input required maxLength={80} value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} /></label>
      </div>
      <PortraitGallery selected={form.portrait} onSelect={(portrait) => setForm({ ...form, portrait })} />
      <label>Место встречи<input maxLength={160} value={form.meeting} onChange={(event) => setForm({ ...form, meeting: event.target.value })} /></label>
      <label>Открытое описание<textarea rows={4} maxLength={6000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      <label className="journey-check"><input type="checkbox" checked={form.visible} onChange={(event) => setForm({ ...form, visible: event.target.checked })} /> Включить досье в публикацию для игроков</label>
      <div className="journey-private">
        <label><span><Shield size={16} /> Личные заметки Мастера</span>
          <textarea ref={notesRef} rows={4} maxLength={10000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
        </label>
        <p>Заметки хранятся в этом браузере. Чтобы раскрыть часть заметки, выделите нужный текст перед копированием. Без выделения копируется вся заметка.</p>
        <button className="journey-button" type="button" disabled={!form.notes.trim()} onClick={copySelection}>Скопировать в открытое описание</button>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="journey-actions">
        <button className="journey-button journey-button--primary">Сохранить черновик</button>
        <button className="journey-button" type="button" onClick={cancel}>Отмена</button>
      </div>
    </form>
  )
}

export default function Journal() {
  const [published, setPublished] = useState<Character[] | null>(null)
  const [drafts, setDrafts] = useState(loadDrafts)
  const master = useMasterMode() === true
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [editing, setEditing] = useState<CharacterDraft | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const detailsRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    void fetch(`${import.meta.env.BASE_URL}${publicJournalPath}`, { cache: 'no-cache', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Не удалось загрузить дневник')
        return publicJournalSchema.parse(await response.json())
      })
      .then(setPublished)
      .catch(() => { if (!controller.signal.aborted) setLoadError(true) })
    return () => controller.abort()
  }, [])

  const draftById = new Map(drafts.map((draft) => [draft.id, draft]))
  const merged = (published ?? []).map((character) => draftById.get(character.id) ?? toDraft(character))
  const publishedIds = new Set((published ?? []).map(({ id }) => id))
  merged.push(...drafts.filter(({ id }) => !publishedIds.has(id)))
  const roster = master ? merged : (published ?? []).map(toDraft)
  const roles = [...new Set(roster.map((character) => character.role))].sort((a, b) => a.localeCompare(b, 'ru'))
  const keyword = query.trim().toLocaleLowerCase('ru')
  const filtered = roster.filter((character) =>
    (!role || character.role === role)
    && `${character.name} ${character.role} ${character.meeting} ${character.description}`.toLocaleLowerCase('ru').includes(keyword),
  )
  const selected = filtered.find(({ id }) => id === selectedId) ?? filtered[0]

  function saveDraft(character: CharacterDraft) {
    const next = [...drafts.filter(({ id }) => id !== character.id), character]
    try {
      localStorage.setItem(journalDraftKey, JSON.stringify(draftsSchema.parse(next)))
      setDrafts(next)
      setSelectedId(character.id)
      setRole('')
      setQuery('')
      setEditing(null)
      setMessage('Черновик сохранён в этом браузере.')
    } catch {
      setMessage('Сохранить черновик в браузере не удалось.')
    }
  }

  function publication() {
    return publicJournalSchema.parse(merged.filter(({ visible }) => visible).map(
      ({ id, name, role: characterRole, meeting, description, portrait }) =>
        characterSchema.parse({ id, name, role: characterRole, meeting, description, portrait }),
    ))
  }

  function exportPublic() {
    try {
      const file = new Blob([`${JSON.stringify(publication(), null, 2)}\n`], { type: 'application/json' })
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = 'characters.json'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage('Для публикации замените public/journal/characters.json скачанным файлом и обновите сайт.')
    } catch {
      setMessage('Не удалось подготовить файл. В дневнике может быть не более 200 персонажей.')
    }
  }

  async function publishLocal() {
    setSaving(true)
    try {
      const next = publication()
      const response = await fetch('/__local-studio/journal', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      })
      if (!response.ok) throw new Error('Публикация не удалась')
      setPublished(next)
      setMessage('Открытые досье сохранены в проекте.')
    } catch {
      setMessage('Не удалось сохранить файл. Можно скачать открытые досье.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="journey-container journey-content">
      <div className="journey-page-header">
        <div>
          <p className="journey-kicker"><BookOpen size={16} /> My Journey</p>
          <h1>Дневник</h1>
          <p>Люди, истории и встречи, которые стоит запомнить.</p>
        </div>

      </div>

      {loadError && <p role="alert">Открытые досье недоступны. <button className="journey-button" onClick={() => window.location.reload()}>Повторить загрузку</button></p>}
      {!loadError && !published && <p role="status">Загрузка досье…</p>}

      {master && <div className="journey-master">
        <div>
          <strong>Досье Мастера</strong>
          <p>Черновики и личные заметки доступны в этом браузере. Игроки увидят опубликованные досье.</p>
        </div>
        {!editing && <div className="journey-actions">
          <button className="journey-button" disabled={merged.length >= 200} onClick={() => {
            setMessage('')
            setEditing({ id: crypto.randomUUID(), name: '', role: '', meeting: '', description: '', notes: '', visible: false })
          }}><FilePlus2 size={16} /> Новый персонаж</button>
          <button className="journey-button" disabled={!published || saving} onClick={exportPublic}><Download size={16} /> Скачать открытые досье</button>
          {localStudioAvailable() && <button className="journey-button journey-button--primary" disabled={!published || saving} onClick={() => void publishLocal()}>Опубликовать локально</button>}
        </div>}
      </div>}
      {message && <p className="journey-notice" role="status">{message}</p>}

      {master && editing ? <Editor key={editing.id} initial={editing} save={saveDraft} cancel={() => setEditing(null)} /> : (
        <>
          <div className="journey-filters">
            <label className="journey-search"><Search size={18} /><input type="search" aria-label="Поиск персонажей" placeholder="Найти персонажа" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
            <select aria-label="Роль персонажа" value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="">Все роли</option>
              {roles.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          {selected ? <div className="journey-journal-grid">
            <ul className="journey-roster">
              {filtered.map((character) => (
                <li key={character.id}>
                  <button type="button" aria-pressed={selected.id === character.id} onClick={() => {
                    setSelectedId(character.id)
                    if (window.matchMedia('(max-width: 700px)').matches) detailsRef.current?.focus()
                  }}>
                    <CharacterPortrait name={character.name} path={character.portrait} />
                    <span><strong>{character.name}</strong><small>{character.role}</small></span>
                    {master && !character.visible && <EyeOff size={16} aria-label="Скрыто" />}
                  </button>
                </li>
              ))}
            </ul>
            <article ref={detailsRef} tabIndex={-1} className="journey-dossier">
              <div className="journey-dossier-main">
                <CharacterPortrait name={selected.name} path={selected.portrait} large />
                <div><p className="journey-kicker">{selected.role}</p><h2>{selected.name}</h2></div>
              </div>
              {selected.meeting && <p className="journey-meeting"><MapPin size={17} /> {selected.meeting}</p>}
              <p className="journey-dossier-text">{selected.description || 'Описание пока не добавлено.'}</p>
              {master && <>
                <div className="journey-private">
                  <strong><Shield size={16} /> Личные заметки Мастера</strong>
                  <p className="journey-dossier-text">{selected.notes || 'Пока нет заметок.'}</p>
                </div>
                <div className="journey-actions">
                  <span className="journey-meeting">{selected.visible ? <Eye size={16} /> : <EyeOff size={16} />}{selected.visible ? 'Включено в следующую публикацию' : 'Скрыто в следующей публикации'}</span>
                  <button className="journey-button" onClick={() => { setMessage(''); setEditing(selected) }}><Pencil size={16} /> Редактировать</button>
                </div>
              </>}
            </article>
          </div> : (published || master) && <p className="journey-notice">Персонажи не найдены.</p>}
        </>
      )}
    </main>
  )
}
