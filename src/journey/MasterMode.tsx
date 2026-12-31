import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { LockKeyhole, Shield, ShieldCheck } from 'lucide-react'
import { masterContext } from './masterContext'

const sessionUrl = `${import.meta.env.BASE_URL}api/master-session`
function LoginDialog({ onClose, onLogin }: { onClose: () => void; onLogin: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => { dialog?.close() }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const field = event.currentTarget.elements.namedItem('password')
    if (!(field instanceof HTMLInputElement) || pending) return
    setMessage('')
    setPending(true)
    try {
      const response = await fetch(sessionUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: field.value }),
      })
      if (response.ok && (await response.json()).active === true) {
        onLogin()
      } else {
        setMessage(response.status === 401 ? 'Неверный пароль.' : 'Вход сейчас недоступен.')
        field.select()
      }
    } catch {
      setMessage('Связь с сервером прервалась. Попробуйте ещё раз.')
    } finally {
      setPending(false)
    }
  }

  return (
    <dialog ref={ref} className="journey-dialog" aria-labelledby="master-login-heading" onCancel={(event) => {
      event.preventDefault()
      if (!pending) onClose()
    }}>
      <form className="journey-dialog-form" onSubmit={(event) => void submit(event)}>
        <LockKeyhole size={23} />
        <h2 id="master-login-heading">Вход для Мастера</h2>
        <label>Пароль<input name="password" type="password" required maxLength={200} autoComplete="current-password" /></label>
        {message && <p role="alert">{message}</p>}
        <div className="journey-actions">
          <button className="journey-button journey-button--primary" disabled={pending}>Войти</button>
          <button className="journey-button" type="button" disabled={pending} onClick={onClose}>Отмена</button>
        </div>
      </form>
    </dialog>
  )
}

export default function MasterMode({ children }: {
  children: (control: ReactNode, toggle: () => void) => ReactNode
}) {
  const [active, setActive] = useState<boolean | null>(null)
  const [open, setOpen] = useState(false)
  const [exitError, setExitError] = useState('')
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    let check: AbortController | undefined
    const refresh = () => {
      check?.abort()
      const current = new AbortController()
      check = current
      void fetch(sessionUrl, { signal: current.signal, cache: 'no-store' })
        .then(async (response) => response.ok && (await response.json()).active === true)
        .then((valid) => { if (!current.signal.aborted) setActive(valid) })
        .catch(() => { if (!current.signal.aborted) setActive(false) })
    }
    const restore = (event: PageTransitionEvent) => { if (event.persisted) refresh() }
    refresh()
    window.addEventListener('pageshow', restore)
    return () => {
      check?.abort()
      window.removeEventListener('pageshow', restore)
    }
  }, [])

  const toggle = useCallback(async () => {
    if (active === null || open || leaving) return
    if (!active) {
      setOpen(true)
      return
    }
    setLeaving(true)
    setExitError('')
    try {
      const response = await fetch(sessionUrl, { method: 'DELETE' })
      if (!response.ok) throw new Error('logout')
      setActive(false)
    } catch {
      setExitError('Выход не выполнен. Попробуйте ещё раз.')
    } finally {
      setLeaving(false)
    }
  }, [active, leaving, open])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.isComposing) return
      if (event.code !== 'KeyD' && event.key.toLowerCase() !== 'd') return
      const target = event.target
      if (target instanceof HTMLElement
          && (target.isContentEditable || target.closest('input, textarea, select, dialog[open], [role="dialog"]'))) return
      event.preventDefault()
      void toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  const button = (
    <button className="journey-master-toggle" type="button" aria-label="Режим Мастера"
      title={active ? 'Выйти из режима Мастера (Shift+D)' : 'Режим Мастера (Shift+D)'}
      aria-pressed={active === true} aria-keyshortcuts="Shift+D" disabled={active === null || leaving} onClick={() => void toggle()}>
      {active ? <ShieldCheck size={19} /> : <Shield size={19} />}
    </button>
  )

  return (
    <masterContext.Provider value={active}>
      {children(button, toggle)}
      {open && <LoginDialog onClose={() => setOpen(false)} onLogin={() => { setOpen(false); setActive(true) }} />}
      {exitError && <p className="journey-master-error" role="alert">{exitError}</p>}
    </masterContext.Provider>
  )
}
