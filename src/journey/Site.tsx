import { lazy, Suspense } from 'react'
import { ArrowDownRight, ArrowRight, BookOpen, Compass, Dices, House, Map, MoveUpRight } from 'lucide-react'
import MasterMode from './MasterMode'
import './journey.css'

const CampaignMap = lazy(() => import('../App'))
const Journal = lazy(() => import('./Journal'))
const Games = lazy(() => import('./Games'))

const sections = [
  { id: 'map', title: 'Карта мира', nav: 'Карта', Icon: Map, description: 'Открывайте города, исследуйте регионы и отмечайте места, куда хочется вернуться.' },
  { id: 'journal', title: 'Дневник', nav: 'Дневник', Icon: BookOpen, description: 'Вспоминайте, кого встретили в дороге, и перечитывайте досье персонажей.' },
  { id: 'games', title: 'Испытания', nav: 'Испытания', Icon: Dices, description: 'Испытайте ловкость на замке или дождитесь момента для карманной кражи.' },
] as const

export default function Site() {
  const params = new URLSearchParams(window.location.search)
  const requested = params.get('section')
  const section = sections.find(({ id }) => id === requested)?.id
    ?? (params.has('campaign') || params.has('map') ? 'map' : 'home')
  const base = import.meta.env.BASE_URL
  const mapParams = new URLSearchParams({ section: 'map' })
  for (const key of ['campaign', 'map']) {
    const value = params.get(key)
    if (value) mapParams.set(key, value)
  }
  const route = (id: string) => id === 'map' ? `${base}?${mapParams}` : `${base}?section=${id}`

  return (
    <MasterMode>{(masterControl, toggleMasterMode) => <div className={`journey-site${section === 'map' ? ' journey-site--map' : ''}`}>
      <header className="journey-top">
        <div className="journey-top-inner">
          <a className="journey-brand" href={base} aria-label="My Journey, главная">
            <span className="journey-logo"><Compass size={23} strokeWidth={1.45} /></span>
            <span>My Journey</span>
          </a>
          <nav aria-label="Разделы сайта">
            <a href={base} aria-current={section === 'home' ? 'page' : undefined}><House size={16} /><span>Главная</span></a>
            {sections.map(({ id, nav, Icon }) => (
              <a key={id} href={route(id)} aria-current={section === id ? 'page' : undefined}><Icon size={16} /><span>{nav}</span></a>
            ))}
            {masterControl}
          </nav>
        </div>
      </header>

      {section === 'home' ? (
        <main className="journey-home journey-container">
          <section className="journey-hero">
            <div className="journey-hero-content">
              <p className="journey-kicker"><Compass size={15} /> Кампания «Золотой век»</p>
              <h1>My Journey</h1>
              <p className="journey-hero-lead">Исследуйте мир, вспоминайте встречи и проверяйте ловкость прямо за игровым столом.</p>
              <a className="journey-button journey-button--primary" href={route('map')}><Map size={17} /> Открыть карту <ArrowRight size={17} /></a>
            </div>
          </section>

          <section className="journey-home-sections" aria-labelledby="journey-sections">
            <div className="journey-section-heading">
              <h2 id="journey-sections">Куда отправимся?</h2>
              <ArrowDownRight aria-hidden="true" size={23} />
            </div>
            <div className="journey-cards">
              {sections.map(({ id, title, description, Icon }) => (
                <a className={`journey-card journey-card--${id}`} href={route(id)} key={id}>
                  <span className="journey-card-icon"><Icon size={23} strokeWidth={1.55} /></span>
                  <MoveUpRight className="journey-card-arrow" size={19} aria-hidden="true" />
                  <h3>{title}</h3>
                  <p>{description}</p>
                </a>
              ))}
            </div>
          </section>
        </main>
      ) : (
        <Suspense fallback={<div className="journey-container journey-content" role="status">Загрузка…</div>}>
          {section === 'map' && <div className="journey-map"><CampaignMap onExitDmMode={toggleMasterMode} /></div>}
          {section === 'journal' && <Journal />}
          {section === 'games' && <Games />}
        </Suspense>
      )}
    </div>}</MasterMode>
  )
}
