import { signal } from '@preact/signals'
import { render } from 'preact'
import { match } from 'ts-pattern'
import credits from '../credits.json'
import type { Together } from '../engine/actions.ts'
import { fillScreen } from '../engine/fullscreen.ts'
import { settings, type Setting } from '../engine/settings.ts'
import { subtitle } from '../engine/subtitles.ts'
import { Keys } from './keys.tsx'
import './menu.css'

type Page = 'closed' | 'menu' | 'options' | 'credits'
const page = signal<Page>('closed')
/** The names of the assets in the dream being played. */
const inUse = signal<ReadonlySet<string>>(new Set())

export const isPaused = () => page.value !== 'closed'
export const pause = () => { if (!isPaused()) page.value = 'menu' }
export const unpause = () => { page.value = 'closed' }
export const creditDream = (names: ReadonlySet<string>) => { inUse.value = names }

const Slider = ({ setting }: { setting: Setting }) => (
  <label>
    {setting}
    <input type="range" min="0" max="1" step="0.01" value={settings.value[setting]}
      onInput={e => { settings.value = { ...settings.value, [setting]: Number(e.currentTarget.value) } }} />
  </label>
)

const isFullscreen = signal(document.fullscreenElement !== null)
document.addEventListener('fullscreenchange', () => { isFullscreen.value = document.fullscreenElement !== null })
const Fullscreen = () => document.fullscreenEnabled ? (
  <label>
    fullscreen
    <input type="checkbox" checked={isFullscreen.value}
      onChange={e => { void (e.currentTarget.checked ? fillScreen() : document.exitFullscreen()).catch(() => { isFullscreen.value = document.fullscreenElement !== null }) }} />
  </label>
) : null

const Credits = () => {
  const isHere = ({ name }: { name: string }) => inUse.value.has(name)
  return (
    <ul class="credits">
      {[...credits.filter(isHere), ...credits.filter(c => !isHere(c))].map(credit => (
        <li key={`${credit.kind} ${credit.name}`} class={isHere(credit) ? 'here' : ''}>
          <a href={credit.url} target="_blank" rel="noreferrer">{credit.title}</a>
          <span>{credit.author}</span>
          <span>{credit.license}</span>
        </li>
      ))}
    </ul>
  )
}

type Actions = { resume(): void; skip(): void; together: Together }
const Menu = ({ resume, skip, together }: Actions) => {
  const open = (wanted: Page) => () => { page.value = page.value === wanted ? 'menu' : wanted }
  return (
    <div class="menu" onClick={e => { if (e.target === e.currentTarget) resume() }}>
      <nav>
        <button onClick={resume}>resume</button>
        <button onClick={skip}>skip</button>
        <button onClick={open('options')}>options</button>
        {page.value === 'options' && <div class="options">
          <Slider setting="sfx" />
          <Slider setting="music" />
          <Slider setting="mouse sensitivity" />
          <Fullscreen />
        </div>}
        <button onClick={open('credits')}>credits</button>
      </nav>
      {page.value === 'options' && <Keys together={together} />}
      {page.value === 'credits' && <Credits />}
    </div>
  )
}

/** Words between asterisks are emphasised. */
const Line = ({ line }: { line: string }) => <>{line.split('*').map((words, i) => i % 2 === 1 ? <em key={i}>{words}</em> : words)}</>

const Overlay = (actions: Actions) => <>
  {subtitle.value && <p key={subtitle.value.line} class={subtitle.value.isShown ? 'subtitle' : 'subtitle gone'}><Line line={subtitle.value.line} /></p>}
  {match(page.value).with('closed', () => null).with('menu', 'options', 'credits', () => <Menu {...actions} />).exhaustive()}
</>

export const showOverlay = (actions: Actions) => {
  const layer = document.createElement('div')
  document.body.append(layer)
  render(<Overlay {...actions} />, layer)
}
