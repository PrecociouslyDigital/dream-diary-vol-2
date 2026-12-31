import { MathUtils } from 'three'

/** The syrup is worked out on a square grid laid over the pan, this many metres across. */
export const SPAN = 0.2
export const CELLS = 96
const CELL = SPAN / CELLS
const COUNT = CELLS * CELLS

/** The inside of the pan: how high its surface is at each distance from the middle, in metres. */
const PROFILE = [[0, 0], [0.058, 0], [0.066, 0.0045], [0.076, 0.0195], [0.081, 0.031], [0.087, 0.04], [0.092, 0.0455]] as const
export const RIM = 0.09
export const bowl = (out: number): number => {
  for (let i = 1; i < PROFILE.length; i++) {
    const [[nearer, low], [further, high]] = [PROFILE[i - 1]!, PROFILE[i]!]
    if (out <= further) return low + (high - low) * (out - nearer) / (further - nearer)
  }
  return Infinity
}

/** The middle of a column or row of cells. */
export const along = (index: number) => (index + 0.5) * CELL - SPAN / 2
const cellAt = (metres: number) => MathUtils.clamp(Math.floor((metres + SPAN / 2) / CELL), 0, CELLS - 1)

/** Gravity times density over three times the thickness of hot caramel, in SI units. */
const RUNNINESS = 130
const STEP = 1 / 120

/**
 * A thick liquid that runs over the pan and the food in it. A deep patch runs quickly, and a thin film clings.
 * `food` is the height of the food's top at a spot, or 0 where there is none.
 */
export class Syrup {
  readonly depth = new Float32Array(COUNT)
  /** The height of the liquid's surface, smoothed as surface tension would. */
  readonly skin = new Float32Array(COUNT)
  readonly #ground = new Float32Array(COUNT)
  readonly #pan = Float32Array.from({ length: COUNT }, (_, i) => {
    const out = Math.hypot(along(i % CELLS), along(Math.floor(i / CELLS)))
    return out < RIM ? bowl(out) : Infinity
  })
  readonly #push = new Float32Array(COUNT)
  readonly #change = new Float32Array(COUNT)
  readonly #food: (x: number, z: number) => number
  #owed = 0
  #shift = NaN

  constructor(food: (x: number, z: number) => number, pour: (x: number, z: number, foodHeight: number) => number) {
    this.#food = food
    this.#layFood(0)
    for (let i = 0; i < COUNT; i++) {
      const [x, z] = [along(i % CELLS), along(Math.floor(i / CELLS))]
      if (this.#pan[i]! < Infinity) this.depth[i] = Math.max(0, pour(x, z, food(x, z)))
    }
    this.#smooth()
  }

  get volume(): number { return this.depth.reduce((sum, d) => sum + d, 0) * CELL * CELL }

  depthAt(x: number, z: number): number { return this.depth[cellAt(z) * CELLS + cellAt(x)]! }
  skinAt(x: number, z: number): number { return this.skin[cellAt(z) * CELLS + cellAt(x)]! }
  /** How fast the skin runs downhill at a spot, in metres a second, when the pan is tilted by `angle` radians. */
  speedAt(x: number, z: number, angle: number): number { return Math.min(0.03, RUNNINESS * this.depthAt(x, z) ** 2 * Math.sin(angle)) }

  #layFood(shift: number) {
    if (shift === this.#shift) return
    this.#shift = shift
    for (let i = 0; i < COUNT; i++) this.#ground[i] = Math.max(this.#pan[i]!, this.#food(along(i % CELLS), along(Math.floor(i / CELLS)) - shift))
  }

  /** `angle` is how far the pan is tipped towards +z, in radians. `shift` is how far the food has slid that way. */
  update(seconds: number, angle: number, shift: number) {
    this.#layFood(shift)
    this.#owed = Math.min(this.#owed + seconds, 4 * STEP)
    for (; this.#owed >= STEP; this.#owed -= STEP) this.#flow(angle)
    this.#smooth()
  }

  #flow(angle: number) {
    const [upright, sideways] = [Math.cos(angle), Math.sin(angle)]
    const [ground, depth, push, change] = [this.#ground, this.depth, this.#push, this.#change]
    for (let i = 0; i < COUNT; i++) push[i] = (ground[i]! + depth[i]!) * upright - along(Math.floor(i / CELLS)) * sideways
    change.fill(0)
    const rate = RUNNINESS * STEP / (CELL * CELL)
    const exchange = (a: number, b: number) => {
      if (ground[a] === Infinity || ground[b] === Infinity) return
      const drop = push[a]! - push[b]!
      const [from, to] = drop > 0 ? [a, b] : [b, a]
      const deep = depth[from]!
      // The caps keep one step from emptying a cell or overshooting level.
      const moved = Math.min(rate * deep ** 3 * Math.abs(drop), deep * 0.2, Math.abs(drop) * 0.2)
      change[from]! -= moved
      change[to]! += moved
    }
    for (let i = 0; i < COUNT; i++) {
      if ((i + 1) % CELLS !== 0) exchange(i, i + 1)
      if (i + CELLS < COUNT) exchange(i, i + CELLS)
    }
    for (let i = 0; i < COUNT; i++) depth[i]! += change[i]!
  }

  #smooth() {
    const [ground, depth, skin] = [this.#ground, this.depth, this.skin]
    for (let i = 0; i < COUNT; i++) skin[i] = ground[i] === Infinity ? 0.0455 : ground[i]! + depth[i]!
    for (let pass = 0; pass < 2; pass++) for (const next of [1, CELLS]) {
      let before = skin[0]!
      for (let i = next; i < COUNT - next; i++) {
        const here = skin[i]!
        if (next === 1) { skin[i] = (before + here * 2 + skin[i + 1]!) / 4; before = here }
        else skin[i] = (skin[i - next]! + here * 2 + skin[i + next]!) / 4
      }
    }
  }
}
