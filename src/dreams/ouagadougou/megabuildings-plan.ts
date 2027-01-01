import type { Metres } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'
import { ARCH, archAlong, ground, onBank, onRiver, PLAZA_HEIGHT } from './valley.ts'

/** `pyramid` is a stepped arcology, `cluster` is a bundle of shafts, `twins` are two shafts joined by bridges, and `cliff` is apartments that stick out of a hillside, towards their +z. */
export type Mega = { at: Metres; turn: number; wide: number; deep: number; tall: number; kind: 'pyramid' | 'cluster' | 'twins' | 'cliff'; seed: number }

/** It stands in front of the arch, on the left as seen from the café. */
const PYRAMID = { x: -625, z: -2480, wide: 430, tall: 400 } as const

/** How high the towers behind the arch can look from the plaza, as a slope. The sun is a little above this. */
const SKYLINE = 0.08

/** Where someone in the café sees the hillside, `aside` degrees to the right of straight ahead and `share` of the way up from the river to the top of the hill. */
const onHillside = (aside: number, share: number): { x: number; z: number; away: number } => {
  const eye = PLAZA_HEIGHT + 4
  const [dx, dz] = [Math.sin(aside * Math.PI / 180), -Math.cos(aside * Math.PI / 180)]
  const slopeTo = (away: number) => (ground(dx * away, dz * away) - eye) / away
  const steps = Array.from({ length: 900 }, (_, i) => 150 + i * 6)
  const wanted = Math.max(...steps.map(slopeTo)) * share
  const away = steps.find(away => slopeTo(away) >= wanted)!
  return { x: dx * away, z: dz * away, away }
}
/** Apartments halfway up the right-hand hillside, which balance the pyramid on the left. */
const CLIFFS = [{ aside: 17.5, share: 0.5, wide: 0.1, tall: 0.075 }, { aside: 23.5, share: 0.6, wide: 0.125, tall: 0.09 }, { aside: 31, share: 0.46, wide: 0.12, tall: 0.095 }] as const
const planCliffs = (): Mega[] => CLIFFS.map(({ aside, share, wide, tall }, i) => {
  const { x, z, away } = onHillside(aside, share)
  // They face out from the hill, and a little towards the café.
  const out = { x: ground(x - 30, z) - ground(x + 30, z), z: ground(x, z - 30) - ground(x, z + 30) }
  const steep = Math.hypot(out.x, out.z)
  const turn = Math.atan2(out.x / steep - x / away, out.z / steep - z / away) * 180 / Math.PI
  const ahead = wide * away * 0.12
  return { at: [x + out.x / steep * ahead, ground(x, z), z + out.z / steep * ahead], turn, wide: wide * away, deep: wide * away * 0.7, tall: tall * away, kind: 'cliff', seed: 40 + i }
})

/** Giant concrete buildings: a pyramid up the valley, apartments in the cliff across from it, and a city of towers beyond the arch, on both sides of the sun. */
export const planMegabuildings = (): Mega[] => {
  const random = dice(77)
  const { x, z, wide, tall } = PYRAMID
  const built: Mega[] = [{ at: [x, ground(x, z), z], turn: 12, wide, deep: wide, tall, kind: 'pyramid', seed: 5 }, ...planCliffs()]
  for (let along = archAlong + 420; along < archAlong + 3400; along += 70) for (const bank of ['near', 'far'] as const) {
    const size = random.between(1, 1.7)
    const kind = random.pick(['cluster', 'cluster', 'twins'] as const)
    const [wide, deep] = ({ cluster: [112 * size, 92 * size], twins: [150 * size, 56 * size] } as const)[kind]
    const { x, z } = onBank(bank, along, random.between(70, 560))
    const half = Math.hypot(wide, deep) / 2
    // Only what shows through the opening from the plaza is worth building.
    const shows = ARCH.across * z / ARCH.z
    if (Math.abs(x - ARCH.x) - half > shows || ground(x, z) > 60) continue
    if (built.some(other => Math.hypot(other.at[0] - x, other.at[2] - z) < half + Math.hypot(other.wide, other.deep) / 2 + 20)) continue
    // Lower towards the middle, so that the two sides frame the sun.
    const aside = Math.min(1, Math.max(0, (Math.abs(x - ARCH.x) / shows - 0.5) * 2.2))
    const tall = Math.hypot(x, z) * SKYLINE * (0.4 + 0.6 * aside) * random.between(0.62, 1)
    built.push({ at: [x, ground(x, z), z], turn: onRiver(along, 0).turn + 90 + random.between(-20, 20), wide, deep, tall, kind, seed: Math.floor(random.roll() * 1e6) })
  }
  return built
}

/** Whether something with radius `half` at `x`, `z` would run into one of them. */
export const isUnderMega = (megas: readonly Mega[], x: number, z: number, half: number) => megas.some(({ at, wide, deep }) => Math.hypot(at[0] - x, at[2] - z) < Math.hypot(wide, deep) / 2 * 0.92 + half)
