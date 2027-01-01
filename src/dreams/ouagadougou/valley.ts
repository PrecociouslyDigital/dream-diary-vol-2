import { CatmullRomCurve3, MathUtils, Vector3 } from 'three'
import type { Metres } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'

/** The river's middle on the map. It comes in from the right of the view, swings round through the arch, and runs away down the valley. The water is at height 0. */
const COURSE = new CatmullRomCurve3(([[760, 1100], [600, 700], [470, 420], [335, 100], [235, -150], [150, -380], [80, -600], [40, -780], [25, -950], [22, -1150], [35, -1400], [40, -1800], [20, -2700]] as const).map(([x, z]) => new Vector3(x, 0, z)))
const PIECES = 420
const middle = COURSE.getSpacedPoints(PIECES)
export const RIVER_LENGTH = COURSE.getLength()
const PIECE = RIVER_LENGTH / PIECES

/** The near bank is the one below the plaza. */
export type Bank = 'near' | 'far'
/** A place measured from the river. `along` is metres downstream, and `inland` is metres from the water's edge, negative over the water. */
export type FromRiver = { bank: Bank; along: number; inland: number }

const HALF_WIDE = 110

/** A spot on the river. `aside` is metres from the middle towards the near bank. `turn` is the way the river flows, in degrees, for something that faces +z. */
export const onRiver = (along: number, aside: number): { x: number; z: number; turn: number } => {
  const i = MathUtils.clamp(along / PIECE, 0, PIECES - 1)
  const [a, b] = [middle[Math.floor(i)]!, middle[Math.floor(i) + 1]!]
  const [flowX, flowZ] = [(b.x - a.x) / PIECE, (b.z - a.z) / PIECE]
  const t = i % 1
  return { x: MathUtils.lerp(a.x, b.x, t) + flowZ * aside, z: MathUtils.lerp(a.z, b.z, t) - flowX * aside, turn: MathUtils.radToDeg(Math.atan2(flowX, flowZ)) }
}

const nearestPiece = (x: number, z: number) => {
  let [best, least] = [0, Infinity]
  for (let i = 0; i <= PIECES; i++) {
    const away = (middle[i]!.x - x) ** 2 + (middle[i]!.z - z) ** 2
    if (away < least) [best, least] = [i, away]
  }
  return { piece: best, away: Math.sqrt(least) }
}

/** `across` and `high` are half the width and the full height of the opening. The concrete reaches `wide` metres from the middle, into both hillsides. */
export const ARCH = { x: 25, z: -950, turn: 7, thick: 62, across: 240, high: 365, top: 450, wide: 560 } as const
const ARCH_ALONG = nearestPiece(ARCH.x, ARCH.z).piece * PIECE
export const archAlong = ARCH_ALONG
export const plazaAlong = nearestPiece(0, 0).piece * PIECE

/** Where a spot on the map is, measured from the river. */
export const fromRiver = (x: number, z: number): FromRiver => {
  const { piece, away } = nearestPiece(x, z)
  const [a, b] = [middle[Math.min(piece, PIECES - 1)]!, middle[Math.min(piece, PIECES - 1) + 1]!]
  const side = (b.z - a.z) * (x - a.x) - (b.x - a.x) * (z - a.z)
  const along = piece * PIECE
  return { bank: side > 0 ? 'near' : 'far', along, inland: away - HALF_WIDE }
}
/** A spot on a bank, `inland` metres from the edge of the water. */
export const onBank = (bank: Bank, along: number, inland: number) => onRiver(along, (HALF_WIDE + inland) * (bank === 'near' ? 1 : -1))

export const PLAZA_HEIGHT = 100
export const QUAY = { height: 3.6, width: 20 } as const

/** 1 at the arch, where the valley is narrowest, and 0 far from it. */
const narrowing = (x: number, z: number) => {
  const turn = MathUtils.degToRad(ARCH.turn)
  return Math.exp(-((((x - ARCH.x) * Math.sin(turn) + (z - ARCH.z) * Math.cos(turn)) / 260) ** 2))
}

/** The height of the land, before anything is built on it. */
export const ground = (x: number, z: number): number => {
  const { bank, inland } = fromRiver(x, z)
  if (inland < 1) return -8
  if (inland < QUAY.width) return QUAY.height - 0.1
  const beyond = inland - QUAY.width
  // The valley's sides, which close in on the arch. Gullies run down them.
  const narrow = narrowing(x, z)
  const rough = Math.sin(x * 0.0061 + 1.3) * Math.cos(z * 0.0049) * 0.5 + Math.sin(x * 0.013 + z * 0.009) * 0.25 + Math.sin(x * 0.031 - z * 0.027) * 0.09
  const crag = Math.sin(x * 0.083 + z * 0.021) * Math.sin(z * 0.071 - x * 0.033) * 9 + Math.sin(x * 0.171 + z * 0.14) * 3.5
  const reach = MathUtils.lerp(400, 190, narrow)
  const climbed = MathUtils.clamp((inland - 122 + (rough * 60 + crag * 1.6) * MathUtils.smoothstep(inland, 130, 260)) / reach, 0, 1)
  // The plateau on top is level with the road over the arch.
  const side = (ARCH.top - 1 - QUAY.height) * climbed ** 1.25
  if (bank === 'far') return QUAY.height + side
  const outwards = Math.hypot(x * 0.8, Math.min(0, z))
  // It falls away fast enough to leave the river in view over the roofs.
  const hill = Math.max(0, 82 - outwards * 0.262)
  return QUAY.height + Math.min(Math.max(hill, side), beyond * MathUtils.lerp(0.95, 6, narrow))
}

/** The freeway runs along the top of the arch, and straight on over the plateau at both ends. */
export const FREEWAY = new CatmullRomCurve3([-1300, -650, 0, 650, 1300].map(x => {
  const turn = MathUtils.degToRad(ARCH.turn)
  return new Vector3(ARCH.x + x * Math.cos(turn), ARCH.top, ARCH.z - x * Math.sin(turn))
}))
/** A lower road along the near bank, which passes under the arch beside the water. */
const VIADUCT = { inland: 36, height: 23 } as const
export const EXPRESSWAY = new CatmullRomCurve3(Array.from({ length: 56 }, (_, i) => {
  const { x, z } = onBank('near', 120 + i * 50, VIADUCT.inland)
  return new Vector3(x, VIADUCT.height, z)
}))
const beneath = EXPRESSWAY.getSpacedPoints(300)

export type Kind = 'flats' | 'works' | 'offices' | 'tower'
export type Building = { at: Metres; turn: number; wide: number; deep: number; tall: number; kind: Kind; away: number; seed: number }

const LOT = 29
const LOWEST = 6.4
/** How high something can be without hiding the river from the plaza. */
export const room = (x: number, z: number) => fromRiver(x, z).bank === 'far' || z < -420 ? 40 : 101 - Math.hypot(x, z) * 0.262 - ground(x, z)
const nearArch = (x: number, z: number) => Math.abs(x - ARCH.x) < ARCH.wide && Math.abs(z - ARCH.z) < 50
/** Buildings only go where their foundations can reach the ground. */
const isTooSteep = (x: number, z: number) => Math.hypot(ground(x + 9, z) - ground(x - 9, z), ground(x, z + 9) - ground(x, z - 9)) > 13

/** Nothing is built on ground higher than this. */
const TREELINE = 135
/** The factories, flats and offices that can be seen from the plaza or the river. They line up with the river. */
export const planBuildings = (): Building[] => {
  const random = dice(226)
  const buildings: Building[] = []
  for (let gridX = -48; gridX < 36; gridX++) for (let gridZ = -82; gridZ < 3; gridZ++) {
    const [x, z] = [(gridX + (gridZ % 2) * 0.5) * LOT + random.between(-3, 3), gridZ * LOT * 0.86 + random.between(-3, 3)]
    const away = Math.hypot(x, z)
    if ((Math.abs(x - 1) < 36 && z > -30) || (z > 20 && x < 60) || nearArch(x, z) || Math.abs(x) > 260 - z * 1.15) continue
    const { bank, inland, along } = fromRiver(x, z)
    if (inland < QUAY.width + 19 || inland > 620 || ground(x, z) > TREELINE || isTooSteep(x, z) || beneath.some(p => Math.hypot(p.x - x, p.z - z) < 27)) continue
    const most = room(x, z)
    if (most < LOWEST) continue
    if (random.chance(inland > 300 ? 0.45 : 0.1)) continue
    const isTower = along > ARCH_ALONG + 120 && random.chance(0.34)
    const kind = isTower ? 'tower' : random.pick(inland < 110 ? ['works', 'works', 'flats', 'offices'] : ['flats', 'flats', 'works', 'offices'])
    const [wide, deep] = ({ flats: [random.between(20, 27), random.between(10, 13)], works: [random.between(22, 28), random.between(15, 20)], offices: [random.between(15, 24), random.between(13, 18)], tower: [random.between(20, 27), random.between(14, 18)] } as const)[kind]
    const wanted = { flats: random.pick([12.8, 16, 16, 19.2]), works: random.between(7, 10.5), offices: random.pick([9.6, 12.8, 16, 22.4]), tower: random.between(56, 104) }[kind]
    const tall = isTower ? wanted : Math.min(wanted, most)
    buildings.push({ at: [x, ground(x, z), z], turn: onRiver(along, 0).turn + random.pick([90, 90, 0, 180, -90]) + random.between(-3, 3), wide, deep, tall, kind, away, seed: Math.floor(random.roll() * 1e6) })
  }
  return buildings
}
