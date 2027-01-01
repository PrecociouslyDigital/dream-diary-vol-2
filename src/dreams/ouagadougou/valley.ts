import { CatmullRomCurve3, MathUtils, Vector3 } from 'three'
import type { Metres } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'

/** The arch's distance from the plaza in metres, and how much it is scaled up from the shape in `arch.ts`. */
const AWAY = 6650
const SIZE = 4
/** `across` and `high` are half the width and the full height of the opening. `leg` is how much of each side shows at the water. The concrete reaches `wide` metres from the middle, into both hillsides. */
export const ARCH = { x: 40, z: -AWAY, turn: 2, size: SIZE, thick: 62 * SIZE, across: 205 * SIZE, leg: 95 * SIZE, high: 365 * SIZE, top: 450 * SIZE, wide: 640 * SIZE } as const
/** How high the sun is, as a slope. From the plaza, it is in the middle of the opening. */
export const SUN_SLOPE = (ARCH.high * 0.43) / AWAY

/** The river's middle on the map. It comes in from the right of the view, winds down the valley, and runs straight through the arch towards the sun. Then it bends away to the right, so that land closes off the view. The water is at height 0. */
const COURSE = new CatmullRomCurve3(([[860, 1100], [660, 700], [510, 420], [370, 100], [265, -150], [180, -400], [90, -750], [0, -1300], [-60, -2000], [-20, -3000], [50, -0.66 * AWAY], [45, -0.84 * AWAY], [40, -AWAY], [50, -AWAY - 900], [190, -AWAY - 1800], [800, -AWAY - 2700], [2100, -AWAY - 3250], [5600, -AWAY - 3600]] as const).map(([x, z]) => new Vector3(x, 0, z)))
const PIECES = 1200
COURSE.arcLengthDivisions = PIECES * 2
const middle = COURSE.getSpacedPoints(PIECES)
export const RIVER_LENGTH = COURSE.getLength()
const PIECE = RIVER_LENGTH / PIECES

/** The near bank is the one below the plaza. */
export type Bank = 'near' | 'far'
/** A place measured from the river. `along` is metres downstream, and `inland` is metres from the water's edge, negative over the water. */
export type FromRiver = { bank: Bank; along: number; inland: number }

/** A spot on the river. `aside` is metres from the middle towards the near bank. `turn` is the way the river flows, in degrees, for something that faces +z. */
export const onRiver = (along: number, aside: number): { x: number; z: number; turn: number } => {
  const i = MathUtils.clamp(along / PIECE, 0, PIECES - 1)
  const [a, b] = [middle[Math.floor(i)]!, middle[Math.floor(i) + 1]!]
  const [flowX, flowZ] = [(b.x - a.x) / PIECE, (b.z - a.z) / PIECE]
  const t = i % 1
  return { x: MathUtils.lerp(a.x, b.x, t) + flowZ * aside, z: MathUtils.lerp(a.z, b.z, t) - flowX * aside, turn: MathUtils.radToDeg(Math.atan2(flowX, flowZ)) }
}

const COARSE = 20
const nearestPiece = (x: number, z: number) => {
  let [best, least] = [0, Infinity]
  const search = (from: number, to: number, step: number) => {
    for (let i = Math.max(0, from); i <= Math.min(PIECES, to); i += step) {
      const away = (middle[i]!.x - x) ** 2 + (middle[i]!.z - z) ** 2
      if (away < least) [best, least] = [i, away]
    }
  }
  search(0, PIECES, COARSE)
  search(best - COARSE, best + COARSE, 1)
  return { piece: best, away: Math.sqrt(least) }
}

export const archAlong = nearestPiece(ARCH.x, ARCH.z).piece * PIECE
export const plazaAlong = nearestPiece(0, 0).piece * PIECE

/** 0 by the plaza, and 1 from a little before the arch onwards. The valley is at its biggest at the arch. */
const growth = (along: number) => MathUtils.smoothstep(along, plazaAlong + 400, archAlong - 500)
/** Half the width of the river. */
export const halfWidth = (along: number) => MathUtils.lerp(128, ARCH.across * 0.6, growth(along))

/** Where a spot on the map is, measured from the river. */
export const fromRiver = (x: number, z: number): FromRiver => {
  const { piece, away } = nearestPiece(x, z)
  const [a, b] = [middle[Math.min(piece, PIECES - 1)]!, middle[Math.min(piece, PIECES - 1) + 1]!]
  const side = (b.z - a.z) * (x - a.x) - (b.x - a.x) * (z - a.z)
  const along = piece * PIECE
  return { bank: side > 0 ? 'near' : 'far', along, inland: away - halfWidth(along) }
}
/** A spot on a bank, `inland` metres from the edge of the water. */
export const onBank = (bank: Bank, along: number, inland: number) => onRiver(along, (halfWidth(along) + inland) * (bank === 'near' ? 1 : -1))

export const PLAZA_HEIGHT = 100
export const QUAY = { height: 3.6, width: 20 } as const

/** The height of the land, before anything is built on it. */
export const ground = (x: number, z: number): number => {
  const { bank, along, inland } = fromRiver(x, z)
  if (inland < 1) return -8
  if (inland < QUAY.width) return QUAY.height - 0.1
  const big = growth(along)
  // Gullies run down the valley's sides.
  const rough = Math.sin(x * 0.0061 + 1.3) * Math.cos(z * 0.0049) * 0.5 + Math.sin(x * 0.013 + z * 0.009) * 0.25 + Math.sin(x * 0.031 - z * 0.027) * 0.09
  const crag = Math.sin(x * 0.083 + z * 0.021) * Math.sin(z * 0.071 - x * 0.033) * 9 + Math.sin(x * 0.171 + z * 0.14) * 3.5
  const foot = MathUtils.lerp(175, ARCH.across + ARCH.leg - halfWidth(along), big)
  const climbed = MathUtils.clamp((inland - foot + (rough * 60 + crag * 1.6) * MathUtils.smoothstep(inland, foot, foot + 140) * (1 + 2 * big)) / MathUtils.lerp(430, 900, big), 0, 1)
  // Beyond the arch, the valley opens out into a plain.
  const open = MathUtils.smoothstep(ARCH.z - z, 700, 2300)
  // The plateau on top rises along the valley, until it is level with the road over the arch.
  const side = QUAY.height + (MathUtils.lerp(400, ARCH.top - 1, big) - QUAY.height) * climbed ** 1.25 * (1 - 0.985 * open)
  if (bank === 'far') return side
  const outwards = Math.hypot(x * 0.8, Math.min(0, z))
  // It falls away fast enough to leave the river in view over the roofs.
  const hill = Math.max(0, 82 - outwards * 0.262)
  return Math.max(QUAY.height + Math.min(hill, (inland - QUAY.width) * 0.95), side)
}

/** Where the gondola starts along the river, and how far it goes, in metres. */
export const RIDE = { from: archAlong - AWAY * 0.5, length: 300 } as const
/** The closest the player can get to a spot, from the plaza or the gondola, and how far away that is. */
export const nearestPlayer = (x: number, z: number): { x: number; z: number; away: number } => {
  const [start, end] = [onRiver(RIDE.from, 0), onRiver(RIDE.from + RIDE.length, 0)]
  const rider = { x: start.x, z: MathUtils.clamp(z, end.z, start.z) }
  const toRider = Math.hypot(x - rider.x, z - rider.z)
  return toRider < Math.hypot(x, z) ? { ...rider, away: toRider } : { x: 0, z: 0, away: Math.hypot(x, z) }
}
/** How far a spot is from the closest the player can get to it. */
export const fromPlayer = (x: number, z: number): number => nearestPlayer(x, z).away

/** The freeway runs along the top of the arch, and straight on over the plateau at both ends. */
export const FREEWAY = new CatmullRomCurve3([-4000, -2000, 0, 2000, 4000].map(x => {
  const turn = MathUtils.degToRad(ARCH.turn)
  return new Vector3(ARCH.x + x * Math.cos(turn), ARCH.top, ARCH.z - x * Math.sin(turn))
}))
/** A lower road along the near bank, which passes under the arch beside the water. */
const VIADUCT = { inland: 36, height: 23 } as const
export const EXPRESSWAY = new CatmullRomCurve3(Array.from({ length: Math.floor((archAlong + 1500) / 50) }, (_, i) => {
  const { x, z } = onBank('near', 120 + i * 50, VIADUCT.inland)
  return new Vector3(x, VIADUCT.height, z)
}))

export type Kind = 'flats' | 'works' | 'offices' | 'tower'
export type Building = { at: Metres; turn: number; wide: number; deep: number; tall: number; kind: Kind; away: number; seed: number }

const LOT = 29
const LOWEST = 6.4
/** How high something can be without hiding the river from the plaza. */
export const room = (x: number, z: number): number => {
  if (fromRiver(x, z).bank === 'far' || z < -420) return 40
  const under = 101 - Math.hypot(x, z) * 0.262 - ground(x, z)
  // No river shows behind this part of the bank, so low buildings can fill it.
  return z < -230 && x < 35 ? Math.max(under, 11) : under
}
const nearArch = (x: number, z: number) => Math.abs(x - ARCH.x) < ARCH.wide && Math.abs(z - ARCH.z) < ARCH.thick / 2 + 25
/** Buildings only go where their foundations can reach the ground. */
const isTooSteep = (x: number, z: number) => Math.hypot(ground(x + 9, z) - ground(x - 9, z), ground(x, z + 9) - ground(x, z - 9)) > 13

/** Nothing is built on ground higher than this. */
const TREELINE = 62
/** The factories, flats and offices that can be seen from the plaza or the river. They line up with the river. */
export const planBuildings = (): Building[] => {
  const random = dice(226)
  const buildings: Building[] = []
  for (let gridX = -50; gridX < 52; gridX++) for (let gridZ = -Math.ceil((AWAY + 2600) / 25); gridZ < 3; gridZ++) {
    const [x, z] = [(gridX + (gridZ % 2) * 0.5) * LOT + random.between(-3, 3), gridZ * LOT * 0.86 + random.between(-3, 3)]
    const away = fromPlayer(x, z)
    if ((Math.abs(x - 1) < 36 && z > -30) || (z > 20 && x < 60) || nearArch(x, z) || Math.abs(x) > 260 - z * 1.15) continue
    const { bank, inland, along } = fromRiver(x, z)
    if (inland < QUAY.width + 19 || inland > 620 || ground(x, z) > TREELINE || isTooSteep(x, z) || (bank === 'near' && inland < VIADUCT.inland + 28)) continue
    const most = room(x, z)
    if (most < LOWEST) continue
    if (random.chance(inland > 300 ? 0.45 : 0.1)) continue
    const isTower = away > 700 && random.chance(0.4 * MathUtils.smoothstep(along, plazaAlong + 900, archAlong - 1500))
    const kind = isTower ? 'tower' : random.pick(inland < 110 ? ['works', 'works', 'flats', 'offices'] : ['flats', 'flats', 'works', 'offices'])
    const [wide, deep] = ({ flats: [random.between(20, 27), random.between(10, 13)], works: [random.between(22, 28), random.between(15, 20)], offices: [random.between(15, 24), random.between(13, 18)], tower: [random.between(20, 27), random.between(14, 18)] } as const)[kind]
    const wanted = { flats: random.pick([12.8, 16, 16, 19.2]), works: random.between(7, 10.5), offices: random.pick([9.6, 12.8, 16, 22.4]), tower: random.between(56, 104) }[kind]
    const tall = isTower ? wanted : Math.min(wanted, most)
    buildings.push({ at: [x, ground(x, z), z], turn: onRiver(along, 0).turn + random.pick([90, 90, 0, 180, -90]) + random.between(-3, 3), wide, deep, tall, kind, away, seed: Math.floor(random.roll() * 1e6) })
  }
  return buildings
}
