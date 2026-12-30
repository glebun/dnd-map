import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CircleHelp, Dices, Eye, EyeOff, Hand, KeyRound, LockKeyhole, RotateCcw, ShieldAlert, UnlockKeyhole } from 'lucide-react'
import type { PointerEvent } from 'react'

const levels = {
  easy: { label: 'Лёгкая', tolerance: 13, attempts: 9, green: 1600, yellow: 600, red: 1150, effort: 2250 },
  normal: { label: 'Обычная', tolerance: 8, attempts: 7, green: 1250, yellow: 390, red: 1300, effort: 2650 },
  hard: { label: 'Сложная', tolerance: 4, attempts: 6, green: 850, yellow: 240, red: 1550, effort: 2900 },
} as const
type Level = (typeof levels)[keyof typeof levels]
type Game = 'lock' | 'pocket'
const gameList = [
  { id: 'lock', Icon: KeyRound, title: 'Взлом замка', description: 'Подберите угол и проверьте, насколько свободно поворачивается механизм.' },
  { id: 'pocket', Icon: Hand, title: 'Карманная кража', description: 'Действуйте, пока цель отвлеклась, и замрите, как только она насторожится.' },
] as const

function newTarget() {
  const magnitude = 12 + Math.floor(Math.random() * 64)
  return Math.random() < 0.5 ? magnitude : -magnitude
}

function LockGame({ level }: { level: Level }) {
  const [target, setTarget] = useState(newTarget)
  const [angle, setAngle] = useState(0)
  const [turn, setTurn] = useState(0)
  const [attempts, setAttempts] = useState<number>(level.attempts)
  const [open, setOpen] = useState(false)
  const [feedback, setFeedback] = useState('Выберите угол, затем попробуйте повернуть механизм.')
  const done = open || attempts === 0

  function adjust(value: number) {
    setAngle(Math.max(-85, Math.min(85, value)))
    setTurn(0)
  }

  function aim(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - rect.left - rect.width / 2
    const y = rect.top + rect.height / 2 - event.clientY
    if (Math.hypot(x, y) > 24) adjust(Math.round(Math.atan2(x, Math.max(0, y)) * 180 / Math.PI))
  }

  function tryTurn() {
    const distance = Math.abs(angle - target)
    if (distance <= level.tolerance) {
      setTurn(90)
      setOpen(true)
      setFeedback('Замок открыт.')
      return
    }
    const rotation = Math.max(5, Math.round(78 - distance * 1.2))
    setTurn(rotation)
    setAttempts(attempts - 1)
    setFeedback(attempts === 1 ? 'Отмычка сломалась.' : `Механизм упёрся на ${rotation}°. ${rotation >= 48 ? 'Вы близко.' : 'Попробуйте другой угол.'}`)
  }

  function reset() {
    setTarget(newTarget())
    adjust(0)
    setAttempts(level.attempts)
    setOpen(false)
    setFeedback('Выберите угол, затем попробуйте повернуть механизм.')
  }

  return (
    <div className="journey-game-grid">
      <div className="journey-game-scene">
        <div className="journey-lock" onPointerDown={(event) => {
          if (done || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          aim(event)
        }} onPointerMove={(event) => {
          if (!done && event.currentTarget.hasPointerCapture(event.pointerId)) aim(event)
        }} aria-hidden="true">
          <div className="journey-lock-dial" />
          <div className="journey-lock-core" style={{ rotate: `${turn}deg` }}>{open ? <UnlockKeyhole /> : <LockKeyhole />}</div>
          <div className="journey-lock-needle" style={{ rotate: `${angle}deg` }} />
        </div>
      </div>
      <div className="journey-game-board">
        <div className="journey-meter-title"><strong>Прочность отмычки</strong><span>{attempts} / {level.attempts}</span></div>
        <progress aria-label="Прочность отмычки" value={attempts} max={level.attempts} />
        <label className="journey-game-range">Угол отмычки <output>{angle}°</output>
          <input type="range" min={-85} max={85} value={angle} disabled={done} onChange={(event) => adjust(Number(event.target.value))} />
        </label>
        <p className="journey-game-result" role="status">{feedback}</p>
        <div className="journey-actions">
          <button className="journey-button journey-button--primary" disabled={done} onClick={tryTurn}><KeyRound size={17} /> Повернуть</button>
          <button className="journey-button" onClick={reset}><RotateCcw size={16} /> Новый замок</button>
        </div>
      </div>
    </div>
  )
}

type Phase = 'ready' | 'green' | 'yellow' | 'red' | 'caught' | 'won'
const signals = {
  ready: { label: 'Готовы?', detail: 'Начните попытку и дождитесь зелёного сигнала.', Icon: Hand },
  green: { label: 'Действуйте', detail: 'Цель отвлеклась. Удерживайте кнопку.', Icon: EyeOff },
  yellow: { label: 'Замрите', detail: 'Цель насторожилась. Отпустите кнопку.', Icon: ShieldAlert },
  red: { label: 'Стоп', detail: 'Цель смотрит на вас. Не двигайтесь.', Icon: Eye },
  caught: { label: 'Вас заметили', detail: 'Вы двигались под красным сигналом.', Icon: Eye },
  won: { label: 'Добыча у вас', detail: 'Цель ничего не заметила.', Icon: Hand },
}

function PocketGame({ level }: { level: Level }) {
  const [run, setRun] = useState(0)
  const [phase, setPhase] = useState<Phase>('ready')
  const [progress, setProgress] = useState(0)
  const [held, setHeld] = useState(false)
  const active = phase === 'green' || phase === 'yellow' || phase === 'red'
  const holding = useRef(false)
  const phaseRef = useRef<Phase>('ready')
  const moveRef = useRef<HTMLButtonElement>(null)
  const { label, detail, Icon } = signals[phase]

  function hold(value: boolean) {
    holding.current = value
    setHeld(value)
  }

  useEffect(() => {
    if (run === 0) return
    let frame = 0
    let start = 0
    let last = 0
    let work = 0
    let redHeld = 0
    const leadIn = 650
    const cycle = level.green + level.yellow + level.red
    const warmUp = 150 + Math.random() * 500

    function tick(now: number) {
      start ||= now
      last ||= now
      const step = Math.min(now - last, 60)
      last = now
      const elapsed = now - start
      const index = (elapsed - leadIn - warmUp) % cycle
      let next: Phase = elapsed < leadIn + warmUp ? 'red'
        : index < level.green ? 'green'
          : index < level.green + level.yellow ? 'yellow' : 'red'

      if (holding.current && next === 'green') {
        work = Math.min(level.effort, work + step)
        setProgress(Math.round(work / level.effort * 100))
        if (work >= level.effort) next = 'won'
      }
      redHeld = holding.current && next === 'red' ? redHeld + step : 0
      if (redHeld > 130) next = 'caught'
      if (phaseRef.current !== next) {
        phaseRef.current = next
        setPhase(next)
      }
      if (next === 'caught' || next === 'won') {
        holding.current = false
        setHeld(false)
      } else {
        frame = requestAnimationFrame(tick)
      }
    }

    const pauseOnBlur = () => {
      holding.current = false
      setHeld(false)
    }
    window.addEventListener('blur', pauseOnBlur)
    document.addEventListener('visibilitychange', pauseOnBlur)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('blur', pauseOnBlur)
      document.removeEventListener('visibilitychange', pauseOnBlur)
    }
  }, [level, run])

  function start() {
    hold(false)
    setProgress(0)
    phaseRef.current = 'red'
    setPhase('red')
    setRun(run + 1)
    moveRef.current?.focus()
  }

  return (
    <div className="journey-game-grid">
      <div className={`journey-game-scene journey-signal journey-signal--${phase}`}>
        <div className="journey-signal-lamps" aria-hidden="true"><i /><i /><i /></div>
        <div className="journey-signal-emblem"><Icon size={42} strokeWidth={1.4} /></div>
        <strong role="status">{label}</strong>
      </div>
      <div className="journey-game-board">
        <div className="journey-meter-title"><strong>Прогресс</strong><span>{progress}%</span></div>
        <progress aria-label="Прогресс карманной кражи" value={progress} max={100} />
        <p className="journey-game-result">{detail}</p>
        <div className="journey-actions">
          <button className="journey-button journey-button--primary journey-hold" ref={moveRef} aria-disabled={!active}
            aria-pressed={held}
            onPointerDown={(event) => {
              if (!active || event.button !== 0) return
              event.currentTarget.setPointerCapture(event.pointerId)
              hold(true)
            }}
            onPointerUp={() => hold(false)} onPointerCancel={() => hold(false)} onLostPointerCapture={() => hold(false)}
            onBlur={() => hold(false)}
            onKeyDown={(event) => {
              if (!active || (event.code !== 'Space' && event.code !== 'Enter')) return
              event.preventDefault()
              if (!event.repeat) hold(true)
            }}
            onKeyUp={(event) => {
              if (event.code !== 'Space' && event.code !== 'Enter') return
              event.preventDefault()
              hold(false)
            }}><Hand size={17} /> Удерживать, чтобы действовать</button>
          <button className="journey-button" onClick={start}>{phase === 'ready' ? 'Начать' : 'Новая попытка'}</button>
        </div>
        <p className="journey-game-hint">Мышь, касание или пробел на кнопке действия.</p>
      </div>
    </div>
  )
}

export default function Games() {
  const params = new URLSearchParams(window.location.search)
  const game = gameList.find(({ id }) => id === params.get('game'))
  const difficulty = params.get('difficulty')
  const levelKey = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'normal'
  const gameUrl = (id: Game, mode = levelKey) => `?section=games&game=${id}&difficulty=${mode}`

  return (
    <main className="journey-container journey-content">
      <div className="journey-page-header">
        <div>
          <p className="journey-kicker"><Dices size={16} /> My Journey</p>
          <h1>{game ? game.title : 'Испытания'}</h1>
          <p>{game ? game.description : 'Короткие мини-игры для вашей D&D-сессии.'}</p>
        </div>
        {game && <div className="journey-actions">
          <details className="journey-game-help">
            <summary className="journey-button"><CircleHelp size={17} /> Как играть</summary>
            <div className="journey-help-panel">
              {game.id === 'lock' ? <ol>
                <li>Перетащите указатель на циферблате или измените угол ползунком.</li>
                <li>Нажмите «Повернуть». Чем дальше повернулся механизм, тем ближе вы к нужному углу.</li>
                <li>Неверная попытка снижает прочность отмычки. Подберите угол, пока она цела.</li>
              </ol> : <ol>
                <li>Нажмите «Начать». Дождитесь зелёного сигнала и удерживайте кнопку действия или пробел.</li>
                <li>На жёлтом отпустите кнопку. Если удерживать её на красном, цель заметит вас.</li>
                <li>Повторяйте, пока шкала прогресса не заполнится.</li>
              </ol>}
            </div>
          </details>
          <a className="journey-button" href="?section=games"><ArrowLeft size={17} /> Все испытания</a>
        </div>}
      </div>
      {game ? <>
        <div className="journey-difficulty" aria-label="Сложность">
          <span>Сложность</span>
          {(Object.keys(levels) as (keyof typeof levels)[]).map((id) =>
            <a key={id} className="journey-button" href={gameUrl(game.id, id)} aria-current={levelKey === id ? 'true' : undefined}>{levels[id].label}</a>,
          )}
        </div>
        {game.id === 'lock' ? <LockGame level={levels[levelKey]} /> : <PocketGame level={levels[levelKey]} />}
      </> : <div className="journey-cards journey-cards--two">
        {gameList.map(({ id, Icon, title, description }) => (
          <a className="journey-card" href={gameUrl(id)} key={id}>
            <span className="journey-card-icon"><Icon size={24} /></span>
            <ArrowRight className="journey-card-arrow" size={20} aria-hidden="true" />
            <h2>{title}</h2><p>{description}</p>
          </a>
        ))}
      </div>}
    </main>
  )
}
