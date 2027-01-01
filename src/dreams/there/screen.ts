import { mdiArrowLeft, mdiChevronRight, mdiClockOutline, mdiClose, mdiCoffee, mdiDotsVertical, mdiMapMarkerOutline, mdiMapMarkerPlusOutline, mdiMicrophone, mdiNavigationVariantOutline, mdiPineTree, mdiShareVariantOutline, mdiSilverwareForkKnife, mdiSubwayVariant, mdiSwapVertical, mdiTuneVertical, mdiWifi } from '@mdi/js'
import { match } from 'ts-pattern'
import { ADD_STOPS, ARROW, BUTTONS, CARD, cardLines, drag, furthest, letGo, MENU, MENU_ITEMS, OPENED, OPTIONS, SCREEN, scrolled, SEARCH, SHEET, sheetTop, START, STRIP, tap, tick, TOAST, turn, type App, type Field, type Point, type Tab } from './app.ts'
import { flat, onScreen, TILT, viewOf, type Spot } from './map.ts'
import { HERE, miles, minutes, MODES, route, THERE, type Icon, type Mode, type Place } from './routes.ts'

export const FONT = 'Google Sans Flex Variable'
const font = (weight: number, size: number) => `${weight} ${size}px "${FONT}", Roboto, Arial, sans-serif`

const INK = {
  land: '#162640', street: '#34516f', avenue: '#4a6b8c', park: '#0f4a55', path: '#1d6a63', water: '#000d2a', busy: '#3a9a45',
  route: '#00e8ff', routeEdge: '#006f8f', time: '#001cd2', card: '#292929', sheet: '#131314', button: '#303030', line: '#5f6368', accent: '#58b9ca', pill: '#00363e',
  white: '#e8eaed', grey: '#a9adb2', link: '#a8c7fa', pin: '#e94235', name: '#b4c3d6', place: '#7fb59a',
} as const

type Context = CanvasRenderingContext2D
/** Turns a place into a spot on the screen, for the current view. */
type Project = (place: Place) => Spot
const trace = (c: Context, spot: Project, places: readonly Place[]) => {
  c.beginPath()
  for (const place of places) { const { x, y } = spot(place); c.lineTo(x, y) }
}
const disc = (c: Context, { x, y }: Spot, rings: readonly (readonly [radius: number, colour: string])[]) => {
  for (const [radius, colour] of rings) { c.fillStyle = colour; c.beginPath(); c.arc(x, y, radius, 0, Math.PI * 2); c.fill() }
}
const icon = (c: Context, path: string, x: number, y: number, size: number, colour: string) => {
  c.save()
  c.translate(x - size / 2, y - size / 2)
  c.scale(size / 24, size / 24)
  c.fillStyle = colour
  c.fill(new Path2D(path))
  c.restore()
}
const inks = new Map<string, { left: number; width: number }>()
/** The part of an icon's square that is drawn on, as fractions of its size. */
const ink = (path: string) => {
  const known = inks.get(path)
  if (known) return known
  const SIZE = 96
  const c = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }).getContext('2d')!
  icon(c, path, SIZE / 2, SIZE / 2, SIZE, '#000')
  const pixels = c.getImageData(0, 0, SIZE, SIZE).data
  const inked = Array.from({ length: SIZE }, (_, x) => x).filter(x => Array.from({ length: SIZE }, (_, y) => pixels[(y * SIZE + x) * 4 + 3]!).some(alpha => alpha > 90))
  const found = { left: inked[0]! / SIZE, width: (inked.at(-1)! + 1 - inked[0]!) / SIZE }
  inks.set(path, found)
  return found
}
const pill = (c: Context, x: number, y: number, width: number, height: number, radius: number, colour: string) => {
  c.fillStyle = colour
  c.beginPath()
  c.roundRect(x, y, width, height, radius)
  c.fill()
}
const write = (c: Context, text: string, x: number, y: number, { size, colour, weight = 400, align = 'left' }: { size: number; colour: string; weight?: number; align?: CanvasTextAlign }) => {
  c.font = font(weight, size)
  c.fillStyle = colour
  c.textAlign = align
  c.fillText(text, x, y)
}

const [WEST, EAST, SOUTH, NORTH] = [-6, 9, -16, 24]
const AVENUES = ['West End Ave', 'Broadway', 'Amsterdam Ave', 'Columbus Ave', 'Central Park West']
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

const label = (c: Context, spot: Project, text: string, place: Place, isUpright: boolean) => {
  const { x, y } = spot(place)
  c.save()
  c.translate(x, y)
  c.rotate(isUpright ? TILT - Math.PI / 2 : TILT)
  c.font = font(500, 25)
  c.textAlign = 'center'
  c.lineWidth = 7
  c.lineJoin = 'round'
  c.strokeStyle = INK.land
  c.strokeText(text, 0, 9)
  c.fillStyle = INK.name
  c.fillText(text, 0, 9)
  c.restore()
}

/** Everything on the map that stays the same whichever way you go. */
const drawCity = (c: Context, spot: Project, zoom: number) => {
  const area = (places: readonly Place[], colour: string) => { trace(c, spot, places); c.closePath(); c.fillStyle = colour; c.fill() }
  const road = (places: readonly Place[], width: number, colour: string) => { trace(c, spot, places); c.lineWidth = width * Math.sqrt(zoom); c.strokeStyle = colour; c.stroke() }
  c.lineCap = c.lineJoin = 'round'
  c.fillStyle = INK.land
  c.fillRect(0, 0, SCREEN.width, SCREEN.height)
  for (let street = SOUTH; street <= NORTH; street++) road([[-2.6, street], [2, street]], 7, INK.street)
  for (let avenue = -2; avenue <= 2; avenue++) road([[avenue, SOUTH], [avenue, NORTH]], 13, INK.avenue)
  for (const avenue of [-1, 2]) road([[avenue, SOUTH], [avenue, NORTH]], 7, INK.busy)
  area([[WEST, SOUTH], [-2.95, SOUTH], [-2.85, 4], [-3.0, NORTH], [WEST, NORTH]], INK.water)
  area([[-2.95, SOUTH], [-2.6, SOUTH], [-2.6, NORTH], [-3.0, NORTH], [-2.85, 4]], INK.park)
  area([[2.06, SOUTH], [EAST, SOUTH], [EAST, NORTH], [2.06, NORTH]], INK.park)
  road([[2.35, -16], [2.5, -4], [2.3, 1], [2.55, 4], [2.35, 9], [2.6, NORTH]], 5, INK.path)
  road([[2.06, 1], [2.7, 2.4], [3.4, 1.2]], 4, INK.path)
  area([[2.5, -2.6], [2.7, -1], [2.95, -1.6], [3.0, -3.4], [2.72, -3.9]], INK.water)
  AVENUES.forEach((name, i) => { for (const street of [-4.5, 5.2, 12]) label(c, spot, name, [i - 2, street - (i % 2) * 1.7], true) })
  for (const street of [-5, -3, 2, 5, 9]) label(c, spot, `W ${ordinal(76 + street)} St`, [street % 2 === 0 ? 0.5 : -0.5, street], false)
  const park = spot([2.45, 5.4])
  write(c, 'Central', park.x, park.y, { size: 34, colour: INK.place, weight: 500, align: 'center' })
  write(c, 'Park', park.x, park.y + 38, { size: 34, colour: INK.place, weight: 500, align: 'center' })
  const pins = [[[1.62, 4.5], mdiCoffee, '#f0a45c'], [[-0.35, 2.5], mdiSilverwareForkKnife, '#f0a45c'], [[-1.4, 4.6], mdiCoffee, '#f0a45c'], [[2.2, -1.6], mdiSubwayVariant, '#8fb0cc'], [[-0.9, 0.7], mdiSubwayVariant, '#8fb0cc'], [[2.6, 0.2], mdiPineTree, '#7fc59a']] as const
  for (const [place, path, colour] of pins) {
    const { x, y } = spot(place)
    c.fillStyle = colour
    c.beginPath()
    c.arc(x, y, 22, 0, Math.PI * 2)
    c.fill()
    icon(c, path, x, y, 28, INK.land)
  }
}

const drawRoute = (c: Context, spot: Project, zoom: number, mode: Mode, { from, to, lookup, fix }: App) => {
  const places = lookup > 0 ? [] : route(mode, from, to)
  c.lineCap = c.lineJoin = 'round'
  trace(c, spot, places)
  if (mode.isOnFoot) {
    c.setLineDash([0.1, 25])
    for (const [width, colour] of [[22, INK.routeEdge], [15, INK.route]] as const) { c.lineWidth = width; c.strokeStyle = colour; c.stroke() }
    c.setLineDash([])
  } else for (const [width, colour] of [[24, INK.routeEdge], [17, INK.route]] as const) { c.lineWidth = width; c.strokeStyle = colour; c.stroke() }

  const real = spot(HERE)
  const here = { x: real.x + fix.x * zoom, y: real.y + fix.y * zoom }
  disc(c, here, [[fix.radius * zoom, '#4c8dff33']])
  c.lineWidth = 2.5
  c.strokeStyle = '#6ea3ff99'
  c.stroke()
  disc(c, here, [[25, '#ffffff'], [19, '#0d53ff']])
  if (from === 'there') disc(c, spot(THERE), [[22, '#5f6368'], [16, '#ffffff']])
  const there = spot(to === 'there' ? THERE : HERE)
  c.fillStyle = INK.pin
  c.beginPath()
  c.moveTo(there.x, there.y)
  c.bezierCurveTo(there.x - 8, there.y - 32, there.x - 34, there.y - 40, there.x - 34, there.y - 66)
  c.arc(there.x, there.y - 66, 34, Math.PI, 0)
  c.bezierCurveTo(there.x + 34, there.y - 40, there.x + 8, there.y - 32, there.x, there.y)
  c.fill()
  c.fillStyle = '#5c1511'
  c.beginPath()
  c.arc(there.x, there.y - 66, 12, 0, Math.PI * 2)
  c.fill()

  if (places.length < 2) return
  const longest = places.slice(1).map((to, i) => ({ from: spot(places[i]!), to: spot(to) })).toSorted((a, b) => Math.hypot(b.to.x - b.from.x, b.to.y - b.from.y) - Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y))[0]!
  const [x, y, text] = [(longest.from.x + longest.to.x) / 2, (longest.from.y + longest.to.y) / 2, time(mode, { from, to })]
  c.font = font(600, 34)
  const [pad, tall, away] = [22, 60, 26]
  const width = c.measureText(text).width + pad * 2
  c.fillStyle = INK.time
  c.beginPath()
  c.moveTo(x + 12, y + 5)
  c.lineTo(x + away + 26, y + away)
  c.lineTo(x + away, y + away + 26)
  c.fill()
  pill(c, x + away, y + away - 4, width, tall, 14, INK.time)
  write(c, text, x + away + pad, y + away - 4 + tall / 2 + 12, { size: 34, colour: '#ffffff', weight: 600 })
}

const drawStatus = (c: Context) => {
  write(c, '3:33', 64, 84, { size: 36, colour: '#ffffff', weight: 600 })
  for (let bar = 0; bar < 4; bar++) pill(c, 660 + bar * 12, 82 - (bar + 1) * 7, 8, (bar + 1) * 7, 2, bar < 3 ? '#ffffff' : '#ffffff55')
  icon(c, mdiWifi, 738, 68, 42, '#ffffff')
  pill(c, 774, 54, 56, 30, 9, '#ffffff66')
  pill(c, 774, 54, 31, 30, 9, '#ffffff')
}

const drawCard = (c: Context, app: App) => {
  const lines = cardLines(app)
  const last = lines.at(-1)!.y
  c.save()
  c.shadowColor = '#0009'
  c.shadowBlur = 16
  pill(c, 42, 160, 812, last - 111, 26, INK.card)
  c.restore()
  for (const [radius, colour] of [[18, '#ffffff'], [12, app.from === 'you' ? '#0d53ff' : '#3c4043']] as const) { c.fillStyle = colour; c.beginPath(); c.arc(94, 210, radius, 0, Math.PI * 2); c.fill() }
  for (const { y, field, text } of lines) {
    write(c, text, 131, y + 13, { size: 37, colour: text === 'Your location' ? INK.link : INK.white })
    if (field === 'to') continue
    for (const down of [38, 50, 62]) pill(c, 92.5, y + down - 1.5, 3, 3, 1.5, INK.grey)
    c.fillStyle = INK.line
    c.fillRect(131, y + 49, 622, 2)
    if (field === 'stop') disc(c, { x: 94, y }, [[14, INK.grey], [9, INK.card]])
  }
  icon(c, mdiMapMarkerOutline, 94, last, 42, '#f28b82')
  icon(c, mdiDotsVertical, CARD.iconsX, CARD.from, 46, INK.white)
  icon(c, mdiSwapVertical, CARD.iconsX, last, 54, INK.white)
}

const drawMenu = (c: Context) => {
  c.save()
  c.shadowColor = '#000c'
  c.shadowBlur = 22
  pill(c, MENU.left, MENU.top, MENU.right - MENU.left, (MENU.first - MENU.top) * 2 + (MENU_ITEMS.length - 1) * MENU.gap, 16, '#2e2f32')
  c.restore()
  MENU_ITEMS.forEach((item, i) => write(c, item, MENU.left + 33, MENU.first + i * MENU.gap + 13, { size: 38, colour: INK.white }))
}

const TIME = 30
const RUSH = 18
type Trip = Pick<App, 'from' | 'to'>
const time = (mode: Mode, { from, to }: Trip) => `${minutes(mode, from, to)} min`
const iconWidth = ({ paths, isRushing }: Icon) => paths.reduce((sum, path) => sum + ink(path).width * STRIP.icon, (paths.length - 1) * 3 + (isRushing ? RUSH : 0))

const layTabs = (c: Context): readonly Tab[] => {
  c.font = font(500, TIME)
  let left = 0
  return MODES.map(mode => {
    const width = iconWidth(mode.icon) + STRIP.near + c.measureText(time(mode, OPENED)).width
    const tab = { left, width }
    left += width + STRIP.gap
    return tab
  })
}

const drawIcon = (c: Context, { paths, isRushing }: Icon, left: number, y: number, colour: string) => {
  let from = left + (isRushing ? RUSH : 0)
  for (const path of paths) {
    const { left: blank, width } = ink(path)
    icon(c, path, from - blank * STRIP.icon + STRIP.icon / 2, y, STRIP.icon, colour)
    from += width * STRIP.icon + 3
  }
  if (isRushing) for (const [up, long] of [[-9, 10], [0, 14], [9, 10]] as const) pill(c, left + RUSH - 4 - long, y + up - 1.75, long, 3.5, 1.75, colour)
}

const drawSheet = (c: Context, tabs: readonly Tab[], app: App) => {
  const { chosen, scroll, lookup, isRetiming } = app
  const mode = MODES[chosen] ?? MODES[0]
  c.save()
  c.translate(0, sheetTop(app) - SHEET.down)
  c.fillStyle = INK.sheet
  c.beginPath()
  c.roundRect(0, SHEET.down, SCREEN.width, SCREEN.height, [44, 44, 0, 0])
  c.fill()
  pill(c, 406, 1210, 84, 8, 4, INK.line)
  c.font = font(500, 52)
  const fits = Math.min(1, 620 / c.measureText(mode.name).width)
  write(c, mode.name, 42, BUTTONS.y + 24, { size: 52 * fits, colour: INK.white, weight: 500 })
  for (const [x, path] of [[BUTTONS.options, mdiTuneVertical], [BUTTONS.share, mdiShareVariantOutline]] as const) {
    c.fillStyle = INK.button
    c.beginPath()
    c.arc(x, BUTTONS.y, BUTTONS.radius, 0, Math.PI * 2)
    c.fill()
    icon(c, path, x, BUTTONS.y, 36, INK.white)
  }

  c.save()
  c.beginPath()
  c.rect(0, STRIP.top, SCREEN.width, STRIP.bottom - STRIP.top)
  c.clip()
  const line = ARROW.y
  MODES.forEach((mode, i) => {
    const [tab, colour] = [tabs[i]!, i === chosen ? INK.accent : INK.grey]
    const left = STRIP.left + tab.left - scroll
    // Icons sit in the middle of their tabs until the times are in.
    const wide = isRetiming ? Math.max(iconWidth(mode.icon), 40) + 48 : tab.width
    const from = left + (tab.width - wide) / 2
    drawIcon(c, mode.icon, isRetiming ? left + (tab.width - iconWidth(mode.icon)) / 2 : left, line, colour)
    if (!isRetiming) write(c, time(mode, app), left + iconWidth(mode.icon) + STRIP.near, line + 11, { size: TIME, colour, weight: 500 })
    if (i === chosen) pill(c, from, STRIP.bottom - 7, wide, 14, 7, INK.accent)
  })
  const more = furthest(tabs) - scroll
  if (more > 4) {
    const fade = c.createLinearGradient(SCREEN.width - STRIP.arrow - 30, 0, SCREEN.width - STRIP.arrow + 4, 0)
    fade.addColorStop(0, `${INK.sheet}00`)
    fade.addColorStop(1, INK.sheet)
    c.fillStyle = fade
    c.fillRect(SCREEN.width - STRIP.arrow - 30, STRIP.top, STRIP.arrow + 30, STRIP.bottom - STRIP.top)
    c.fillStyle = INK.button
    c.beginPath()
    c.arc(ARROW.x, ARROW.y, ARROW.radius, 0, Math.PI * 2)
    c.fill()
    icon(c, mdiChevronRight, ARROW.x + 1, ARROW.y, 44, INK.white)
  }
  c.restore()
  c.fillStyle = INK.line
  c.fillRect(0, STRIP.bottom, SCREEN.width, 2)

  const up = scrolled(app)
  if (up < HEADLINE) {
    c.save()
    c.beginPath()
    c.rect(0, STRIP.bottom + 2, SCREEN.width, HEADLINE)
    c.clip()
    if (lookup > 0) write(c, 'Finding best route...', 42, 1520 - up, { size: 36, colour: INK.grey })
    else write(c, time(mode, app), 42, 1556 - up, { size: 56, colour: '#81c995', weight: 500 })
    const after = 42 + c.measureText(time(mode, app)).width + 14
    if (lookup === 0) write(c, `(${miles(route(mode, app.from, app.to)).toFixed(1)} mi)`, after, 1556 - up, { size: 56, colour: INK.white })
    c.restore()
  }
  c.restore()

  c.fillStyle = INK.sheet
  c.fillRect(0, SHEET.buttons, SCREEN.width, SCREEN.height - SHEET.buttons)
  if (lookup > 0 || sheetTop(app) < SHEET.down - 4) { c.fillStyle = INK.line; c.fillRect(0, SHEET.buttons, SCREEN.width, 2) }
  pill(c, 335, 1908, 226, 8, 4, INK.white)
  if (lookup > 0) return
  pill(c, START.left, 1768, START.width, 88, 44, INK.accent)
  icon(c, mdiNavigationVariantOutline, 92, 1812, 40, '#00252b')
  write(c, 'Start', 126, 1825, { size: 37, colour: '#00252b', weight: 500 })
  pill(c, ADD_STOPS.left, 1768, ADD_STOPS.width, 88, 44, INK.pill)
  icon(c, mdiMapMarkerPlusOutline, 334, 1812, 42, '#a5eeff')
  write(c, 'Add stops', 370, 1825, { size: 37, colour: '#a5eeff', weight: 500 })
}

const drawDirections = (c: Context, tabs: readonly Tab[], app: App) => {
  const view = viewOf(app.flight)
  const spot: Project = place => onScreen(flat(place), view)
  drawCity(c, spot, view.zoom)
  drawRoute(c, spot, view.zoom, MODES[app.chosen] ?? MODES[0], app)
  drawCard(c, app)
  drawSheet(c, tabs, app)
  if (app.page.kind === 'directions' && app.page.isMenuOpen) drawMenu(c)
}

const drawOptions = (c: Context, { avoidsFerries }: App) => {
  c.fillStyle = INK.sheet
  c.fillRect(0, 0, SCREEN.width, SCREEN.height)
  icon(c, mdiClose, OPTIONS.closeX, OPTIONS.closeY, 50, INK.white)
  write(c, 'Trip options', SCREEN.width / 2, OPTIONS.closeY + 14, { size: 42, colour: INK.white, align: 'center' })
  write(c, 'Avoid ferries', 42, OPTIONS.switchY + 13, { size: 38, colour: INK.white })
  pill(c, 770, OPTIONS.switchY - 15, 60, 30, 15, avoidsFerries ? '#2f6f7b' : INK.line)
  c.fillStyle = avoidsFerries ? INK.accent : '#3c3c3c'
  c.beginPath()
  c.arc(avoidsFerries ? 816 : 784, OPTIONS.switchY, 21, 0, Math.PI * 2)
  c.fill()
  pill(c, 335, 1908, 226, 8, 4, INK.white)
}

const HINTS: Record<Field, string> = { from: 'Choose start location', to: 'Choose destination', stop: 'Choose stop', 'new stop': 'Add stop' }
const drawSearch = (c: Context, field: Field) => {
  c.fillStyle = INK.sheet
  c.fillRect(0, 0, SCREEN.width, SCREEN.height)
  pill(c, 25, SEARCH.barY - 50, 846, 100, 50, INK.button)
  icon(c, mdiArrowLeft, SEARCH.backX, SEARCH.barY, 48, INK.white)
  c.fillStyle = INK.accent
  c.fillRect(126, SEARCH.barY - 32, 4, 64)
  write(c, HINTS[field], 132, SEARCH.barY + 16, { size: 45, colour: INK.grey })
  icon(c, mdiMicrophone, 820, SEARCH.barY, 48, INK.white)
  write(c, 'Recent', 42, 352, { size: 35, colour: INK.white, weight: 500 })
  for (let i = 0; i < SEARCH.results; i++) {
    const y = SEARCH.first + i * SEARCH.gap
    c.fillStyle = '#3c4043'
    c.beginPath()
    c.arc(84, y, 33, 0, Math.PI * 2)
    c.fill()
    icon(c, mdiClockOutline, 84, y, 42, INK.white)
    write(c, 'There', 168, y - 12, { size: 39, colour: INK.white })
    write(c, 'There, New York, NY 10024', 168, y + 40, { size: 35, colour: INK.grey })
    c.fillStyle = INK.line
    if (i < SEARCH.results - 1) c.fillRect(168, y + SEARCH.gap / 2, SCREEN.width - 168, 2)
  }
  pill(c, 335, 1908, 226, 8, 4, INK.white)
}

/** The message that something was copied, and where it goes on the screen. */
export const drawToast = () => {
  const text = 'Maps copied to your clipboard'
  const canvas = Object.assign(document.createElement('canvas'), { width: 680, height: 136 })
  const c = canvas.getContext('2d')!
  c.font = font(500, 34)
  const width = c.measureText(text).width + 88
  c.shadowColor = '#000a'
  c.shadowBlur = 24
  pill(c, (canvas.width - width) / 2, 24, width, 88, 44, '#3b3d41')
  c.shadowBlur = 0
  write(c, text, canvas.width / 2, 80, { size: 34, colour: '#ffffff', weight: 500, align: 'center' })
  return { canvas, y: 1704 }
}

/** The height of the time at the top of the sheet's contents. */
const HEADLINE = 126
/** Grey placeholders shown while a route is looked up. */
export const SEARCHING = {
  summary: [{ y: 85, width: 168, height: 42 }, { y: 144, width: 294, height: 49 }, { y: 211, width: 336, height: 33 }],
  buttons: { y: 1768, width: 185, height: 84 },
  tall: 288,
} as const
/** The height of the stretch of placeholders that repeats. */
export const PLACEHOLDERS = 1660
/** Grey shapes where the details of the trip would be, in white so that they can be tinted. */
export const drawPlaceholders = () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: SCREEN.width, height: PLACEHOLDERS })
  const c = canvas.getContext('2d')!
  const bar = (x: number, y: number, width: number, height = 30, corner = 9) => pill(c, x, y, width, height, corner, '#ffffff')
  for (const [y, width] of [[6, 560], [60, 470], [114, 340]] as const) bar(42, y, width)
  bar(34, 206, 828, 236, 28)
  bar(50, 500, 50, 50, 25)
  for (const [y, width] of [[500, 610], [544, 480]] as const) bar(134, y, width)
  bar(50, 660, 34, 34)
  bar(134, 662, 130)
  for (const [x, y, width] of [[134, 716, 330], [134, 766, 350], [500, 766, 250], [134, 816, 250], [400, 816, 250]] as const) bar(x, y, width, 38, 10)
  bar(34, 930, 150, 36)
  for (const [y, width, note] of [[1030, 300, 180], [1200, 420, 350], [1370, 260, 290], [1540, 380, 220]] as const) {
    bar(42, y, 50, 50, 25)
    bar(134, y + 4, width)
    bar(134, y + 56, note, 26)
    bar(698, y - 8, 156, 100, 4)
  }
  return canvas
}

/** Seconds between pictures. Sending each one to the graphics card takes a while. */
const FRAME = 1 / 32

/** The phone's screen, redrawn only when something on it changes. */
export const buildScreen = () => {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width: SCREEN.width, height: SCREEN.height })
  const context = canvas.getContext('2d')!
  const tabs = layTabs(context)
  let app = OPENED
  let drawn: App | undefined
  let sinceDrawn = 0
  return {
    canvas,
    reset() { app = OPENED },
    get hasStarted() { return app.hasStarted },
    /** Where the placeholders are, if any can be seen. `scrolled` is how much of them is out of sight above. `summary` is the line that `SEARCHING.summary` is measured from. */
    get placeholders(): { top: number; bottom: number; scrolled: number; isSearching: boolean; summary: number | undefined } | undefined {
      if (app.page.kind !== 'directions') return undefined
      const [from, up] = [sheetTop(app) + STRIP.bottom + 2 - SHEET.down, scrolled(app)]
      const above = app.lookup > 0 ? SEARCHING.tall : HEADLINE
      return { top: Math.min(SHEET.buttons, from + Math.max(0, above - up)), bottom: SHEET.buttons, scrolled: Math.max(0, up - above), isSearching: app.lookup > 0, summary: app.lookup > 0 && up === 0 ? from : undefined }
    },
    /** How solid the message is, from 0 to 1. */
    get toast() { return app.toast > 0 ? Math.min(1, app.toast / 0.35, (TOAST - app.toast) / 0.15) : 0 },
    turn(at: Point, notches: number) { app = turn(app, tabs, at, notches) },
    tap(at: Point) { app = tap(app, tabs, at) },
    drag(from: Point, by: Point) { app = drag(app, tabs, from, by) },
    letGo() { app = letGo(app) },
    /** Returns whether the picture changed. */
    update(seconds: number, metresWalked: number): boolean {
      app = tick(app, seconds, { metresWalked, roll: Math.random })
      sinceDrawn += seconds
      if (drawn && sinceDrawn < FRAME) return false
      if (drawn && (Object.keys(app) as (keyof App)[]).every(key => app[key] === drawn![key])) return false
      drawn = app
      sinceDrawn = 0
      match(app.page)
        .with({ kind: 'directions' }, () => drawDirections(context, tabs, app))
        .with({ kind: 'options' }, () => drawOptions(context, app))
        .with({ kind: 'search' }, page => drawSearch(context, page.for))
        .exhaustive()
      drawStatus(context)
      return true
    },
  }
}
