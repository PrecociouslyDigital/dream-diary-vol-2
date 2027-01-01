import { Color, type Material } from 'three'
import { dice } from '../../engine/kit.ts'
import type { Tuft } from '../../engine/leaves.ts'
import type { Quads, Spot } from '../../engine/quads.ts'
import type { Mega } from './megabuildings-plan.ts'

/** `clumps` and `strands` collect the plants, for the caller to grow. */
export type MegaKit = { quads: Quads; concrete: Material; facade: Material; plain: Material; clumps: Tuft[]; strands: Tuft[] }
type Parts = { kit: MegaKit; spot: Spot; random: ReturnType<typeof dice>; mega: Mega }

const GREY = new Color('#c9ced4')
const [DARK, WINDOWS] = [new Color('#8f979f'), new Color('#8d95a0')]
const LEAVES = ['#4f7a2a', '#5f8a30', '#3f6a2a', '#74963a', '#86a044'] as const
/** Brighter than white, so that they glow. */
const SIGNS = [new Color('#ffb060').multiplyScalar(4.5), new Color('#ffb060').multiplyScalar(4.5), new Color('#69dcff').multiplyScalar(2.6), new Color('#ff5f8f').multiplyScalar(3)] as const
/** How far they reach into the ground. */
const FOOT = 130

/** Ivy along the edge of a terrace, `long` metres from end to end, which hangs down the wall below it. */
const drape = ({ kit: { clumps, strands }, spot, random }: Parts, [x, y, z]: readonly [number, number, number], long: number, isAlongX: boolean, way: 1 | -1, reach: number) => {
  const green = () => new Color(random.pick(LEAVES)).multiplyScalar(random.between(0.65, 1.1))
  const out = spot.way(isAlongX ? [0, 0.15, way] : [way, 0.15, 0])
  const phase = random.between(0, 6)
  for (let t = -long / 2; t < long / 2; t += random.between(3.5, 6)) {
    // It falls in uneven streaks.
    const lush = Math.max(0, 0.45 + 0.35 * Math.sin(t * 0.09 + phase) + 0.3 * Math.sin(t * 0.37 + phase * 2))
    const by = way * random.between(0.5, 2)
    const at = (up: number) => spot.world(isAlongX ? [x + t, y + up, z + by] : [x + by, y + up, z + t])
    clumps.push({ at: at(random.between(0, 2)), out, size: random.between(5, 8.5), colour: green() })
    const falls = reach * lush ** 1.6 * random.between(0.3, 1.5)
    for (let down = 1; down < falls; down += 9) strands.push({ at: at(-down), out, size: Math.min(random.between(11, 16), falls - down + 5), colour: green(), isHanging: true })
  }
}

/** Trees and bushes on a flat roof. */
const plant = ({ kit: { clumps }, spot, random }: Parts, [x, y, z]: readonly [number, number, number], wide: number, deep: number) => {
  for (let i = wide * deep / 120; i > 0; i--) clumps.push({
    at: spot.world([x + random.between(-wide, wide) / 2, y + random.between(1, 6), z + random.between(-deep, deep) / 2]), out: spot.way([random.between(-0.3, 0.3), 1, random.between(-0.3, 0.3)]), size: random.between(7, 14), colour: new Color(random.pick(LEAVES)).multiplyScalar(random.between(0.6, 1)),
  })
}

/** An upright block: windows set back between concrete fins, tied together by belts. */
const shaft = (parts: Parts, [x, y, z]: readonly [number, number, number], [wide, tall, deep]: readonly [number, number, number], belt: number) => {
  const { kit: { concrete, facade, plain }, spot: { box }, random } = parts
  const SET_BACK = 3.2
  box(facade, WINDOWS, [x, y, z], [wide - SET_BACK * 2, tall, deep - SET_BACK * 2])
  for (const [long, across, isAlongX] of [[wide, deep, true], [deep, wide, false]] as const) {
    const fins = Math.max(2, Math.round(long / 15))
    for (let i = 0; i <= fins; i++) for (const side of [-1, 1]) {
      const isCorner = i === 0 || i === fins
      if (isCorner && !isAlongX) continue
      const [broad, t] = [isCorner ? 8 : 3.4, (i / fins - 0.5) * (long - (isCorner ? 8 : 3.4))]
      const [thick, out] = [isCorner ? 8 : 4.4, side * (across - (isCorner ? 8 : 4.4)) / 2]
      box(concrete, GREY, isAlongX ? [x + t, y, z + out] : [x + out, y, z + t], isAlongX ? [broad, tall, thick] : [thick, tall, broad])
    }
  }
  for (let up = y + belt * random.between(0.7, 1); up < y + tall - 12; up += belt * random.between(0.75, 1.3)) {
    box(concrete, DARK, [x, up, z], [wide + 3, 8, deep + 3])
    // A line of light under the belt.
    const sign = random.pick(SIGNS)
    if (random.chance(0.7)) box(plain, sign, [x, up - 2.4, z], [wide - SET_BACK, 1.5, deep - SET_BACK])
    for (const side of [-1, 1] as const) {
      if (random.chance(0.75)) drape(parts, [x, up + 8, z + side * (deep + 3) / 2], wide, true, side, 46)
      if (random.chance(0.45)) drape(parts, [x + side * (wide + 3) / 2, up + 8, z], deep, false, side, 38)
    }
  }
  box(concrete, GREY, [x, y + tall, z], [wide + 1, 6, deep + 1])
  plant(parts, [x, y + tall + 6, z], wide * 0.85, deep * 0.85)
  for (const side of [-1, 1] as const) drape(parts, [x, y + tall + 6, z + side * (deep + 1) / 2], wide, true, side, 60)
}

const mast = ({ kit: { plain }, spot: { box } }: Parts, [x, y, z]: readonly [number, number, number], tall: number) => {
  box(plain, DARK, [x, y, z], [2.2, tall, 2.2])
  box(plain, new Color('#ff4030').multiplyScalar(6), [x, y + tall, z], [3, 3, 3])
}

const KINDS: Record<Mega['kind'], (parts: Parts) => void> = {
  cluster(parts) {
    const { mega: { wide, deep, tall }, random } = parts
    const spots = [[0, 0, 1], [-0.31, 0.16, 0.78], [0.31, -0.12, 0.62], [-0.05, -0.36, 0.46], [0.28, 0.34, 0.34]] as const
    for (const [i, [x, z, share]] of spots.entries()) {
      const high = tall * share * (i === 0 ? 1 : random.between(0.88, 1.08))
      shaft(parts, [x * wide, -FOOT, z * deep], [wide * random.between(0.36, 0.44), FOOT + high, deep * random.between(0.4, 0.48)], Math.max(62, tall / 8))
      if (i < 2) mast(parts, [x * wide, high + 6, z * deep], tall * random.between(0.09, 0.16))
    }
  },
  twins(parts) {
    const { kit: { concrete, facade }, spot: { box }, mega: { wide, deep, tall }, random } = parts
    const each = wide * 0.3
    for (const side of [-1, 1]) shaft(parts, [side * (wide - each) / 2, -FOOT, 0], [each, FOOT + tall * (side < 0 ? 1 : 0.86), deep], Math.max(70, tall / 8))
    for (const share of [0.3, 0.56, 0.8]) {
      const [up, thick] = [tall * share * random.between(0.94, 1.04), 15]
      box(facade, WINDOWS, [0, up, 0], [wide - each * 2 + 8, thick, deep * 0.62])
      for (const y of [up - 5, up + thick]) box(concrete, GREY, [0, y, 0], [wide - each * 2 + 7, 5, deep * 0.72])
      plant(parts, [0, up + thick + 5, 0], wide - each * 2, deep * 0.6)
      for (const side of [-1, 1] as const) drape(parts, [0, up + thick + 5, side * deep * 0.36], wide - each * 2, true, side, 52)
    }
    mast(parts, [-(wide - each) / 2, tall + 6, 0], tall * 0.13)
  },
  block({ kit: { concrete, facade }, spot: { box }, mega: { wide, deep, tall }, random }) {
    const shade = GREY.clone().multiplyScalar(random.between(0.75, 1))
    box(facade, WINDOWS, [0, -30, 0], [wide, 30 + tall, deep])
    for (const side of [-1, 1]) box(concrete, shade, [side * wide * 0.36, -30, 0], [wide * 0.16, 30 + tall * 1.04, deep + 8])
    box(concrete, shade, [0, tall, 0], [wide * 0.5, tall * random.between(0.05, 0.16), deep * 0.6])
  },
  cliff(parts) {
    const { kit: { concrete, facade, plain }, spot: { box, quad }, mega: { wide, deep, tall }, random } = parts
    // Trays of apartments, one on another. Some stick out further than the ones below.
    const TRAYS = [[0.1, 0.72, 0.3], [-0.1, 0.86, 0.46], [0.07, 0.8, 0.36], [-0.05, 1, 0.56], [0.12, 0.66, 0.42], [-0.14, 0.5, 0.26]] as const
    const high = tall / TRAYS.length
    const slab = high * 0.2
    for (const [i, [aside, share, out]] of TRAYS.entries()) {
      const [x, y, across, reach] = [aside * wide, (i - TRAYS.length * 0.35) * high, share * wide, out * deep]
      const [front, back] = [reach, -deep]
      const middle = (front + back) / 2
      box(facade, WINDOWS, [x, y + slab, middle - high * 0.12], [across - high * 0.3, high - slab, front - back - high * 0.24])
      box(concrete, GREY, [x, y, middle], [across, slab, front - back])
      // The underside shows from the river.
      quad(concrete, DARK, [x - across / 2, y, back], [x + across / 2, y, back], [x + across / 2, y, front], [x - across / 2, y, front])
      box(concrete, GREY, [x, y + slab, front - high * 0.04], [across, high * 0.18, high * 0.08])
      const fins = Math.round(across / (high * 0.95))
      for (let n = 0; n <= fins; n++) box(concrete, GREY, [x + (n / fins - 0.5) * (across - high * 0.14), y + slab, front - high * 0.26], [high * 0.14, high - slab, high * 0.4])
      if (random.chance(0.7)) box(plain, SIGNS[0], [x + random.between(-0.3, 0.3) * across, y + slab, front - high * 0.2], [high * random.between(0.7, 1.6), high * 0.5, 0.6])
      const roof = TRAYS[i + 1]
      if (!roof || roof[2] < out) plant(parts, [x, y + high + slab * 0.5, front - high * 0.7], across * 0.9, high * 0.7)
      drape(parts, [x, y + slab + high * 0.1, front], across, true, 1, high * 1.1)
      // Buttresses carry the weight back into the rock.
      for (const side of [-0.32, 0.32]) {
        const [at, thick, low] = [x + side * across, high * 0.16, y - high * 0.9]
        for (const way of [-1, 1] as const) {
          const edge = at + way * thick
          const corners = [[edge, y, back], [edge, y, front * 0.8], [edge, low, back * 0.3], [edge, low, back]] as const
          if (way > 0) quad(concrete, GREY, corners[3], corners[2], corners[1], corners[0])
          else quad(concrete, GREY, corners[0], corners[1], corners[2], corners[3])
        }
        quad(concrete, GREY, [at - thick, low, back * 0.3], [at + thick, low, back * 0.3], [at + thick, y, front * 0.8], [at - thick, y, front * 0.8])
      }
    }
    const top = TRAYS.length * 0.65 * high
    box(concrete, GREY, [wide * 0.2, -tall * 0.35, -deep * 0.25], [high * 0.9, top + tall * 0.35 + high * 0.9, high * 0.9])
    mast(parts, [wide * 0.2, top + high * 0.9, -deep * 0.25], high * 1.1)
  },
  pyramid(parts) {
    const { kit: { concrete, facade, plain }, spot: { box }, mega: { wide, tall }, random } = parts
    const TIERS = 12
    const high = tall / TIERS
    const glow = SIGNS[0]
    box(concrete, DARK, [0, -FOOT, 0], [wide + 14, FOOT + 6, wide + 14])
    for (let i = 0; i < TIERS; i++) {
      const [across, next] = [wide * (1 - i / TIERS * 0.84), wide * (1 - (i + 1) / TIERS * 0.84)]
      const y = 6 + i * high
      box(facade, WINDOWS, [0, y, 0], [across - 12, high - 5, across - 12])
      box(concrete, GREY, [0, y + high - 5, 0], [across, 5, across])
      const fins = Math.max(2, Math.round(across / 24))
      for (const side of [-1, 1] as const) for (const isAlongX of [true, false]) {
        const put = (t: number, out: number): readonly [number, number, number] => isAlongX ? [t, y, side * out] : [side * out, y, t]
        const lay = (broad: number, tall: number, thick: number): readonly [number, number, number] => isAlongX ? [broad, tall, thick] : [thick, tall, broad]
        for (let n = 1; n < fins; n++) {
          const t = (n / fins - 0.5) * across
          if (Math.abs(t) > 14) box(concrete, GREY, put(t, across / 2 - 4), lay(4, high - 5, 7))
        }
        // A strip of light runs up the middle of each side, between two piers.
        for (const edge of [-11, 11]) box(concrete, GREY, put(edge, across / 2 + 1), lay(6, high - 5, 12))
        box(plain, glow, put(0, across / 2 - 3), lay(15, high - 7, 3))
        if (side < 0) for (const end of [-1, 1] as const) box(concrete, GREY, isAlongX ? [end * (across / 2 - 6), y, -(across / 2 - 6)] : [end * (across / 2 - 6), y, across / 2 - 6], [13, high - 5, 13])
        const ledge = y + high
        for (const end of [-1, 1]) {
          const long = across / 2 - 20
          const middle = end * (20 + long / 2)
          drape(parts, isAlongX ? [middle, ledge, side * across / 2] : [side * across / 2, ledge, middle], long, isAlongX, side, high * 0.6)
          const back = (across + next) / 4
          if (random.chance(0.55)) plant(parts, isAlongX ? [middle, ledge, side * back] : [side * back, ledge, middle], isAlongX ? long * 0.7 : (across - next) / 4, isAlongX ? (across - next) / 4 : long * 0.7)
        }
      }
    }
    const top = 6 + tall
    const crown = wide * 0.13
    shaft(parts, [0, top, 0], [crown, tall * 0.13, crown], 400)
    for (const side of [-1, 1]) mast(parts, [side * crown * 0.3, top + tall * 0.13 + 6, 0], tall * random.between(0.1, 0.18))
  },
}

/** Adds one building to the kit. */
export const buildMegabuilding = (kit: MegaKit, mega: Mega) => KINDS[mega.kind]({ kit, mega, spot: kit.quads.at({ at: mega.at, turn: [0, mega.turn, 0] }), random: dice(mega.seed) })
