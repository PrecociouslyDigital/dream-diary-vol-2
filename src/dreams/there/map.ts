import type { Place } from './routes.ts'

/** Manhattan's avenues lean this far east of north. */
export const TILT = 29 * Math.PI / 180
/** Pixels from one avenue or street to the next, at a zoom of 1. */
const AVENUE = 262
const STREET = 67

export type Spot = { x: number; y: number }
/** The map's own flat coordinates, in pixels at a zoom of 1. */
export const flat = ([avenue, street]: Place): Spot => {
  const [east, north] = [avenue * AVENUE, street * STREET]
  return { x: east * Math.cos(TILT) + north * Math.sin(TILT), y: east * Math.sin(TILT) - north * Math.cos(TILT) }
}

/** What the map is centred on, in flat coordinates. */
export type View = Spot & { zoom: number }
/** The part of the screen between the card and the sheet, with room for the pin above a place and the time beside it. */
const FRAME = { left: 110, right: 770, top: 480, bottom: 1110 } as const
const MIDDLE = { x: 448, y: (FRAME.top + FRAME.bottom) / 2 }

/** Where a spot in flat coordinates appears on the screen. */
export const onScreen = ({ x, y }: Spot, view: View): Spot => ({ x: MIDDLE.x + (x - view.x) * view.zoom, y: MIDDLE.y + (y - view.y) * view.zoom })

/** The view that shows all of these places, as large as they fit. The card at the top is `extra` pixels taller than usual. */
export const frame = (places: readonly [Place, ...Place[]] | readonly Place[], extra = 0): View => {
  const ceiling = FRAME.top + extra
  const spots = places.map(flat)
  const [xs, ys] = [spots.map(s => s.x), spots.map(s => s.y)]
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const zoom = Math.min((FRAME.right - FRAME.left) / Math.max(1, right - left), (FRAME.bottom - ceiling) / Math.max(1, bottom - top), 1.9)
  return { x: (left + right) / 2 + (448 - (FRAME.left + FRAME.right) / 2) / zoom, y: (top + bottom) / 2 + (MIDDLE.y - (ceiling + FRAME.bottom) / 2) / zoom, zoom }
}

/** A move from one view to another. `at` runs from 0 to 1. */
export type Flight = { from: View; to: View; at: number }
const SECONDS = 1.25
/** How far the map pulls back in the middle of a move. */
const PULL_BACK = 0.24

/** A flight that has already arrived. */
export const landed = (view: View): Flight => ({ from: view, to: view, at: 1 })
/** Moves a flight forward in time. */
export const fly = (flight: Flight, seconds: number): Flight => flight.at >= 1 ? flight : { ...flight, at: Math.min(1, flight.at + seconds / SECONDS) }

/** The view partway through a flight. */
export const viewOf = ({ from, to, at }: Flight): View => {
  const eased = at < 0.5 ? 4 * at ** 3 : 1 - (2 - 2 * at) ** 3 / 2
  const mix = (a: number, b: number) => a + (b - a) * eased
  return { x: mix(from.x, to.x), y: mix(from.y, to.y), zoom: from.zoom * (to.zoom / from.zoom) ** eased * (1 - PULL_BACK * Math.sin(at * Math.PI) ** 2) }
}

/** Where the phone thinks the player is. It is measured in flat pixels from where they really are. `radius` is how unsure it is. */
export type Fix = Spot & { radius: number; aim: Spot & { radius: number }; wait: number; age: number }
export const UNSURE: Fix = { x: 70, y: -95, radius: 250, aim: { x: 70, y: -95, radius: 250 }, wait: 0.35, age: 0 }

/** Seconds for the error to shrink to about a third. */
const SETTLES = 1.5
/** The player's own walking also moves the dot up and down the street. */
const SWAY = { pixels: 17, perMetre: 0.21 }

/** Every so often the phone gets a new reading, and slides to it. Each reading is better than the last, on the whole. `roll` gives random numbers from 0 to 1. */
export const locate = (fix: Fix, seconds: number, metresWalked: number, roll: () => number): Fix => {
  const age = fix.age + seconds
  const error = Math.exp(-age / SETTLES)
  const isReading = fix.wait <= seconds
  const along = Math.sin(metresWalked * SWAY.perMetre) * SWAY.pixels
  const aim = isReading ? {
    x: along * Math.cos(TILT) + (roll() - 0.5) * (9 + 230 * error), y: along * Math.sin(TILT) + (roll() - 0.5) * (9 + 230 * error),
    radius: 27 + roll() * 16 + 260 * error * (0.55 + roll() * 0.9),
  } : fix.aim
  const ease = 1 - Math.exp(-4.2 * seconds)
  return {
    x: fix.x + (aim.x - fix.x) * ease, y: fix.y + (aim.y - fix.y) * ease, radius: fix.radius + (aim.radius - fix.radius) * ease,
    aim, wait: isReading ? 0.3 + roll() * 0.75 : fix.wait - seconds, age,
  }
}
