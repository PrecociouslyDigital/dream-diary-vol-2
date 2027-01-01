import { match, P } from 'ts-pattern'
import { fly, frame, landed, locate, UNSURE, viewOf, type Fix, type Flight } from './map.ts'
import { HERE, MODES, route, type End } from './routes.ts'

/** Everything is in the screen's own pixels, from its top left corner. Positions on the sheet are for when it is down. */
export const SCREEN = { width: 896, height: 1944, corner: 92 } as const
export const STRIP = { top: 1348, bottom: 1464, left: 42, icon: 40, near: 9, gap: 27, arrow: 82 } as const
export const BUTTONS = { y: 1286, radius: 34, options: 720, share: 820 } as const
export const ARROW = { x: SCREEN.width - 41, y: STRIP.top + 60, radius: 30 } as const
/** The sheet of details, which can be pulled up. `buttons` is the row along the bottom, which stays put. */
export const SHEET = { down: 1192, up: 160, buttons: 1752 } as const
const TRAVEL = SHEET.down - SHEET.up
/** The buttons along the bottom of the screen. Hidden until a route is found. */
export const START = { left: 42, width: 220 } as const
export const ADD_STOPS = { left: 284, width: 300 } as const
/** The card at the top, with the two ends of the trip. `stops` is the most that are listed one by one. */
export const CARD = { iconsX: 803, from: 210, gap: 101, stops: 3 } as const
export const MENU = { left: 316, right: 836, top: 265, first: 331, gap: 101 } as const
export const MENU_ITEMS = ['Options', 'Share directions', 'Refresh'] as const
export const OPTIONS = { closeX: 67, closeY: 202, switchY: 314 } as const
export const SEARCH = { backX: 75, barY: 210, first: 472, gap: 149, results: 10 } as const

/** How many seconds the "copied" message stays up. */
export const TOAST = 2.6
/** How many seconds it takes to look up a trip. Changing only the mode is quicker. */
const LOOKUP = { opening: 2.6, trip: 1.7, mode: 0.95 }

export type Point = { x: number; y: number }
export type Tab = { left: number; width: number }
export type Field = 'from' | 'to' | 'stop' | 'new stop'
export type Page =
  | { kind: 'directions'; isMenuOpen: boolean }
  | { kind: 'options' }
  | { kind: 'search'; for: Field }
export type App = {
  page: Page
  from: End
  to: End
  /** How many stops there are on the way. All of them are There. */
  stops: number
  /** Index into `MODES`. */
  chosen: number
  /** Where the row of modes is scrolled to, and where it is on its way to. */
  scroll: number
  scrollTo: number
  /** How far the sheet has been pulled, and where it is on its way to. Past the top, this scrolls what is on it. */
  pull: number
  pullTo: number
  avoidsFerries: boolean
  /** Starting the trip puts the phone away. */
  hasStarted: boolean
  /** Seconds left of the message, and of looking up the trip. */
  toast: number
  lookup: number
  /** Whether every mode's time is being looked up, or only the chosen one's. */
  isRetiming: boolean
  flight: Flight
  fix: Fix
}
const DIRECTIONS: Page = { kind: 'directions', isMenuOpen: false }
export const OPENED: App = { page: DIRECTIONS, from: 'you', to: 'there', stops: 0, chosen: 1, scroll: 0, scrollTo: 0, pull: 0, pullTo: 0, avoidsFerries: false, hasStarted: false, toast: 0, lookup: LOOKUP.opening, isRetiming: true, flight: landed({ ...frame([HERE]), zoom: 1.75 }), fix: UNSURE }
const lookUp = (app: App): App => ({ ...app, lookup: LOOKUP.trip, isRetiming: true })

/** The lines of the card from top to bottom. Too many stops to fit become a single line. */
export const cardLines = ({ from, to, stops }: App): readonly { y: number; field: Exclude<Field, 'new stop'>; text: string }[] => {
  const name = (end: End) => end === 'you' ? 'Your location' : 'There'
  const between = stops > CARD.stops ? [`${stops} stops`] : Array.from({ length: stops }, () => name('there'))
  return [{ field: 'from' as const, text: name(from) }, ...between.map(text => ({ field: 'stop' as const, text })), { field: 'to' as const, text: name(to) }]
    .map((line, i) => ({ ...line, y: CARD.from + i * CARD.gap }))
}

/** How far the row of modes can scroll. */
export const furthest = (tabs: readonly Tab[]) => {
  const last = tabs.at(-1)
  return last ? Math.max(0, STRIP.left * 2 + last.left + last.width - SCREEN.width) : 0
}

/** Picks a mode, and scrolls the row far enough to show it. */
const choose = (app: App, tabs: readonly Tab[], wanted: number): App => {
  const chosen = Math.min(Math.max(wanted, 0), MODES.length - 1)
  const { left, width } = tabs[chosen]!
  const end = left + width - (SCREEN.width - STRIP.arrow - STRIP.left * 2)
  const found = chosen === app.chosen ? app : { ...app, lookup: Math.max(app.isRetiming ? app.lookup : 0, LOOKUP.mode) }
  return { ...found, chosen, scrollTo: Math.min(furthest(tabs), Math.max(Math.min(app.scrollTo, left), end)) }
}
/** Where the top of the sheet is on the screen. */
export const sheetTop = ({ pull }: App) => SHEET.down - Math.min(pull, TRAVEL)
/** How far what is on the sheet has been scrolled. */
export const scrolled = ({ pull }: App) => Math.max(0, pull - TRAVEL)
/** Where a point would be on the sheet if the sheet were down. */
const onSheet = (app: App, { x, y }: Point): Point => ({ x, y: y + SHEET.down - sheetTop(app) })
const isInStrip = ({ y }: Point) => y >= STRIP.top && y <= STRIP.bottom

/** Turns the mouse wheel. It moves along the row of modes if the finger is on it, and pulls the sheet otherwise. */
export const turn = (app: App, tabs: readonly Tab[], at: Point, notches: number): App => {
  if (notches === 0 || app.page.kind !== 'directions' || app.page.isMenuOpen) return app
  if (at.y > sheetTop(app) && isInStrip(onSheet(app, at))) return choose(app, tabs, app.chosen + notches)
  const isPastTop = app.pullTo > TRAVEL || (app.pullTo === TRAVEL && notches > 0)
  return { ...app, pullTo: isPastTop ? Math.max(TRAVEL, app.pullTo + notches * 170) : notches > 0 ? TRAVEL : 0 }
}

/** Slides a finger that went down at `from`. */
export const drag = (app: App, tabs: readonly Tab[], from: Point, by: Point): App => {
  if (app.page.kind !== 'directions' || app.page.isMenuOpen) return app
  if (isInStrip(onSheet(app, from)) && Math.abs(by.x) > Math.abs(by.y)) {
    const scroll = Math.min(Math.max(app.scroll - by.x, 0), furthest(tabs))
    return { ...app, scroll, scrollTo: scroll }
  }
  const pull = Math.max(0, app.pull - by.y)
  return { ...app, pull, pullTo: pull }
}
/** The sheet doesn't stop halfway. */
export const letGo = (app: App): App => app.pull >= TRAVEL ? app : { ...app, pullTo: app.pull > TRAVEL / 2 ? TRAVEL : 0 }

type Target = 'nothing' | 'menu' | 'shut menu' | 'reverse' | 'more' | 'back' | 'ferries' | 'result' | 'start' | typeof MENU_ITEMS[number] | { search: Field } | { tab: number }
const isNear = ({ x, y }: Point, atX: number, atY: number, reach = 50) => Math.hypot(x - atX, y - atY) <= reach

const inMenu = ({ x, y }: Point): Target =>
  x < MENU.left || x > MENU.right ? 'shut menu' : MENU_ITEMS.find((_, i) => Math.abs(y - (MENU.first + i * MENU.gap)) <= MENU.gap / 2) ?? 'shut menu'

const inDirections = (app: App, tabs: readonly Tab[], seen: Point): Target =>
  seen.y >= SHEET.buttons ? app.lookup > 0 ? 'nothing' : inButtons(seen) : seen.y < sheetTop(app) ? inCard(app, seen) : inSheet(app, tabs, onSheet(app, seen))

const inButtons = ({ x }: Point): Target => {
  const isOn = ({ left, width }: { left: number; width: number }) => x >= left && x <= left + width
  return isOn(START) ? 'start' : isOn(ADD_STOPS) ? { search: 'new stop' } : 'nothing'
}

const inCard = (app: App, point: Point): Target => {
  const lines = cardLines(app)
  if (isNear(point, CARD.iconsX, CARD.from)) return 'menu'
  if (isNear(point, CARD.iconsX, lines.at(-1)!.y)) return 'reverse'
  const line = lines.find(({ y }) => point.x > 42 && point.x < 753 && Math.abs(point.y - y) < CARD.gap / 2)
  return line ? { search: line.field } : 'nothing'
}

const inSheet = (app: App, tabs: readonly Tab[], point: Point): Target => {
  if (isNear(point, BUTTONS.options, BUTTONS.y)) return 'Options'
  if (isNear(point, BUTTONS.share, BUTTONS.y)) return 'Share directions'
  if (!isInStrip(point)) return 'nothing'
  if (app.scroll < furthest(tabs) - 4 && isNear(point, ARROW.x, ARROW.y)) return 'more'
  const tab = tabs.findIndex(({ left, width }) => Math.abs(point.x - (STRIP.left + left - app.scroll + width / 2)) <= (width + STRIP.gap) / 2)
  return tab === -1 ? 'nothing' : { tab }
}

const under = (app: App, tabs: readonly Tab[], point: Point): Target => match(app.page)
  .returnType<Target>()
  .with({ kind: 'directions', isMenuOpen: true }, () => inMenu(point))
  .with({ kind: 'directions' }, () => inDirections(app, tabs, point))
  .with({ kind: 'options' }, () => isNear(point, OPTIONS.closeX, OPTIONS.closeY, 60) ? 'back' : Math.abs(point.y - OPTIONS.switchY) < 50 ? 'ferries' : 'nothing')
  .with({ kind: 'search' }, () => isNear(point, SEARCH.backX, SEARCH.barY, 60) ? 'back' : point.y > SEARCH.first - SEARCH.gap / 2 ? 'result' : 'nothing')
  .exhaustive()

const pick = (app: App, field: Field): App => match(field)
  .returnType<App>()
  .with('from', 'to', end => ({ ...app, [end]: 'there' }))
  .with('stop', () => app)
  .with('new stop', () => ({ ...app, stops: app.stops + 1 }))
  .exhaustive()

/** Taps the screen. */
export const tap = (app: App, tabs: readonly Tab[], point: Point): App => match(under(app, tabs, point))
  .returnType<App>()
  .with('nothing', () => app)
  .with('menu', () => ({ ...app, page: { kind: 'directions', isMenuOpen: true } }))
  .with('shut menu', 'back', () => ({ ...app, page: DIRECTIONS }))
  .with('reverse', () => lookUp({ ...app, from: app.to, to: app.from }))
  .with('Options', () => ({ ...app, page: { kind: 'options' } }))
  .with('Share directions', () => ({ ...app, page: DIRECTIONS, toast: TOAST }))
  .with('Refresh', () => lookUp({ ...app, page: DIRECTIONS }))
  .with('start', () => ({ ...app, hasStarted: true }))
  .with('more', () => ({ ...app, scrollTo: furthest(tabs) }))
  .with('ferries', () => ({ ...app, avoidsFerries: !app.avoidsFerries }))
  // Everywhere you can search for is There.
  .with('result', () => lookUp({ ...app.page.kind === 'search' ? pick(app, app.page.for) : app, page: DIRECTIONS }))
  .with({ search: P.string }, ({ search }) => ({ ...app, page: { kind: 'search', for: search } }))
  .with({ tab: P.number }, ({ tab }) => choose(app, tabs, tab))
  .exhaustive()

export type Walk = { metresWalked: number; roll: () => number }

/** Moves animations, the lookup and the location fix forward in time. */
export const tick = (app: App, seconds: number, { metresWalked, roll }: Walk): App => {
  const ease = (from: number, to: number) => Math.abs(to - from) < 0.5 ? to : from + (to - from) * (1 - Math.exp(-12 * seconds))
  const lookup = Math.max(0, app.lookup - seconds)
  const hasArrived = app.lookup > 0 && lookup === 0
  const flight = hasArrived ? { from: viewOf(app.flight), to: frame(route(MODES[app.chosen] ?? MODES[0], app.from, app.to), cardLines(app).length * CARD.gap - 2 * CARD.gap), at: 0 } : fly(app.flight, seconds)
  return {
    ...app, toast: Math.max(0, app.toast - seconds), lookup, isRetiming: app.isRetiming && lookup > 0, flight, fix: locate(app.fix, seconds, metresWalked, roll),
    scroll: ease(app.scroll, app.scrollTo), pull: ease(app.pull, app.pullTo),
  }
}
