import { Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3, type Material, type Object3D } from 'three'
import { model } from '../../engine/assets.ts'
import { cut, dice, scatter, type Placement } from '../../engine/kit.ts'
import { rest } from '../../engine/pace.ts'
import type { Quads } from '../../engine/quads.ts'
import { DRAWN_ONCE } from '../../engine/stage.ts'
import { halfWidth, onBank, onRiver, plazaAlong, QUAY, RIDE, RIVER_LENGTH, type Bank } from './valley.ts'

const BANKS = ['near', 'far'] as const
type Stretch = { from: number; to: number }
/** The stretches of the river that the player gets close to, in metres along it. Only these have huts and boats. */
const STRETCHES: readonly Stretch[] = [{ from: plazaAlong - 260, to: plazaAlong + 1700 }, { from: RIDE.from - 160, to: RIDE.from + 1100 }]

const put = ({ x, z, turn }: { x: number; z: number; turn: number }, y: number, turned = 0, scale = 1): Placement => ({ at: [x, y, z], turn: [0, turn + turned, 0], scale })

/** Concrete quays down both banks. */
export const buildQuays = (quads: Quads, concrete: Material, earth: Material) => {
  const STEP = 15
  for (const bank of BANKS) for (let along = 0; along < RIVER_LENGTH - STEP; along += STEP) {
    const corner = (at: number, inland: number, y: number) => { const { x, z } = onBank(bank, at, inland); return [x, y, z] as const }
    const [from, to] = bank === 'near' ? [along + STEP, along] : [along, along + STEP]
    const { quad } = quads.at({ at: [0, 0, 0] })
    quad(concrete, new Color('#a9a294'), corner(to, 0, -3), corner(from, 0, -3), corner(from, 0, QUAY.height), corner(to, 0, QUAY.height))
    quad(along % 45 === 0 ? concrete : earth, new Color('#c0a98c'), corner(to, 0, QUAY.height), corner(from, 0, QUAY.height), corner(from, QUAY.width + 3, QUAY.height), corner(to, QUAY.width + 3, QUAY.height))
  }
}

const PAINTS = ['#ffffff', '#e8b64a', '#4f8fb0', '#c9533a', '#6fa06a', '#e9dcc4', '#8a5a3c'] as const

type Fleet = { model: Object3D; spots: Placement[]; dyes?: Color[] }
/** A boat under way. It follows the river at a steady distance from the middle, and starts over when it reaches the end of its stretch. */
export type Sailing = { boat: Object3D; along: number; aside: number; speed: number; sunk: number; turned: number; stretch: Stretch }

/** Everything on and beside the water. Jetties, sheds and factories go into `quads`. `sailing` are the boats that move. */
export const fillWaterfront = async (quads: Quads, materials: Materials): Promise<{ still: Group; sailing: Sailing[] }> => {
  const still = new Group()
  const sailing: Sailing[] = []
  for (const [i, stretch] of STRETCHES.entries()) {
    const filled = await fillStretch(quads, materials, stretch, 71 + i)
    // The river is far below the plaza, so nobody can see that these have no reflection.
    if (i === 0) for (const thing of [filled.still, ...filled.sailing.map(ship => ship.boat)]) thing.traverse(part => part.layers.set(DRAWN_ONCE))
    still.add(filled.still)
    sailing.push(...filled.sailing)
  }
  return { still, sailing }
}

type Materials = { tin: Material; wood: Material; concrete: Material; arch: Material }
const fillStretch = async (quads: Quads, { tin, wood, concrete, arch: chimneys }: Materials, SEEN: Stretch, seed: number): Promise<{ still: Group; sailing: Sailing[] }> => {
  const random = dice(seed)
  const [dugout, rowingBoat, skiff, trawler, steamTug, barge, tinShack, rustyHut, slumHouse, shackRow, dockCrane, freighter] = await Promise.all([
    model('dugout'), model('rowingBoat'), model('skiff'), model('trawler'), model('steamTug'), model('barge'), model('tinShack'), model('rustyHut'), model('slumHouse'), model('shackRow'), model('dockCrane'), model('freighter'),
  ])
  /** Metres to one side of the middle, which is kept clear for the gondola. */
  const lane = (most: number) => random.pick([-1, 1]) * random.between(10, most)
  const along = () => random.between(SEEN.from, SEEN.to)

  // The model's polished steel sparkles from far away.
  dockCrane.traverse(part => { if (part instanceof Mesh && part.material instanceof MeshStandardMaterial) Object.assign(part.material, { roughness: 1, metalness: 0, metalnessMap: null, roughnessMap: null }) })

  const jetties: { bank: Bank; at: number; long: number }[] = []
  for (const bank of BANKS) for (let at = SEEN.from; at < SEEN.to; at += random.between(26, 62)) jetties.push({ bank, at, long: random.between(14, 42) })
  const moored: { kind: 'dugout' | 'rowingBoat' | 'skiff'; spot: Placement }[] = []
  const huts: Placement[] = []
  for (const { bank, at, long } of jetties) {
    const end = onBank(bank, at, -long / 2)
    const { box } = quads.at({ at: [end.x, 0, end.z], turn: [0, end.turn + 90, 0] })
    const planks = new Color(random.pick(['#8d7458', '#7a6249', '#a08a6c']))
    box(wood, planks, [0, 1.5, 0], [2.6, 0.18, long])
    for (let out = -long / 2; out <= long / 2; out += 3.5) for (const side of [-1, 1]) box(wood, planks.clone().multiplyScalar(0.7), [side * 1.25, -2, out], [0.24, 4.3, 0.24])
    for (let out = 4; out < long + 3; out += random.between(2.4, 4.2)) for (const side of [-1, 1]) if (random.chance(0.75)) {
      const kind = random.pick(['dugout', 'dugout', 'dugout', 'rowingBoat', 'skiff'])
      moored.push({ kind, spot: put(onBank(bank, at + side * random.between(6, 8), -out), -0.25, (kind === 'dugout' ? 0 : 90) + random.between(-14, 14), kind === 'dugout' ? random.between(1, 1.7) : 1.15) })
    }
    if (random.chance(0.45)) {
      huts.push(put(onBank(bank, at, -long - 3), 1.7, random.pick([90, -90]), random.between(1, 1.35)))
      const deck = onBank(bank, at, -long - 3)
      const stilts = quads.at({ at: [deck.x, 0, deck.z], turn: [0, deck.turn, 0] })
      stilts.box(wood, planks, [0, 1.5, 0], [7.5, 0.2, 7.5])
      for (const x of [-3.4, 0, 3.4]) for (const z of [-3.4, 0, 3.4]) stilts.box(wood, planks.clone().multiplyScalar(0.6), [x, -2, z], [0.28, 3.6, 0.28])
    }
  }
  await rest()

  const sheds: Placement[] = []
  for (const bank of BANKS) for (let at = SEEN.from; at < SEEN.to; at += random.between(5, 9)) {
    if (random.chance(0.12)) continue
    const inland = random.between(3.5, 15)
    const facing = (bank === 'near' ? -90 : 90) + random.between(-16, 16)
    if (random.chance(0.42)) { (random.chance(0.6) ? huts : sheds).push(put(onBank(bank, at, inland), QUAY.height, facing, random.between(0.9, 1.3))); continue }
    // Plain sheds of corrugated iron fill the gaps.
    const spot = onBank(bank, at, inland)
    const { box, quad } = quads.at({ at: [spot.x, QUAY.height, spot.z], turn: [0, spot.turn + facing, 0] })
    const [wide, deep, tall] = [random.between(3, 7.5), random.between(3, 5.5), random.between(2.3, 4.2)]
    const paint = new Color(random.pick(PAINTS)).lerp(new Color('#a88a6c'), 0.45)
    box(tin, paint, [0, 0, 0], [wide, tall, deep])
    const [x, z] = [wide / 2 + 0.5, deep / 2 + 0.7]
    quad(tin, new Color('#c9a58a').multiplyScalar(random.between(0.7, 1.2)), [-x, tall, z], [x, tall, z], [x, tall + 1, -z], [-x, tall + 1, -z])
    box(wood, new Color('#4c3b2c'), [wide * 0.15, 0, deep / 2 + 0.03], [0.9, 2, 0.08])
  }
  /** The busiest part of the stretch. */
  const midway = SEEN.from + 720
  /** Boats are placed for a river 220 metres wide. This spreads them to fit the real one. */
  const wider = halfWidth(midway) / 110
  const houses = Array.from({ length: 7 }, (_, i) => put(onBank(i % 2 ? 'near' : 'far', SEEN.from + 60 + i * 95, 9), QUAY.height - 0.1, i % 2 ? -90 : 90))
  const rows = Array.from({ length: 6 }, (_, i) => put(onBank(i % 2 ? 'far' : 'near', SEEN.from + 20 + i * 120, 10), QUAY.height - 0.25, i % 2 ? 90 : -90))
  const still = new Group()
  // Factories with saw-toothed roofs, and their chimneys.
  for (const [i, [bank, at]] of ([['far', -65], ['far', -165], ['far', -275], ['near', -120], ['far', 130], ['near', 160], ['far', -390], ['far', 215]] as const).entries()) {
    const spot = onBank(bank, midway + at, 33)
    const { box, quad } = quads.at({ at: [spot.x, QUAY.height - 1, spot.z], turn: [0, spot.turn + (bank === 'near' ? -90 : 90), 0] })
    const [bays, tall] = [5 + i % 3, 9 + i % 4]
    const wall = new Color(random.pick(['#a9a59b', '#b58a66', '#94999a']))
    box(concrete, wall, [0, 0, 0], [bays * 8, tall, 20])
    for (let bay = 0; bay < bays; bay++) {
      const [l, r] = [(bay - bays / 2) * 8, (bay + 1 - bays / 2) * 8]
      quad(tin, new Color('#b9aa9c'), [r, tall, 10], [r, tall, -10], [l, tall + 3.6, -10], [l, tall + 3.6, 10])
      quad(concrete, wall, [l, tall, 10], [r, tall, 10], [l, tall + 3.6, 10], [l, tall + 3.6, 10])
      box(tin, new Color('#39434a'), [(l + r) / 2, tall * 0.35, 10], [5.4, tall * 0.4, 0.2])
    }
    const high = 46 + (i * 17) % 34
    const chimney = new Mesh(new CylinderGeometry(1.5, 2.6, high, 14).translate(bays * 4 + 5, high / 2, -3), chimneys)
    chimney.position.set(spot.x, QUAY.height, spot.z)
    chimney.rotation.y = (spot.turn + (bank === 'near' ? -90 : 90)) * Math.PI / 180
    chimney.castShadow = chimney.receiveShadow = true
    still.add(chimney)
  }
  const cranes = [['far', midway - 120], ['far', midway - 190], ['near', midway - 90], ['far', midway - 330], ['near', midway + 190], ['far', midway + 230], ['far', midway - 255], ['near', midway - 210], ['far', midway - 420], ['near', midway - 330]] as const

  const fleets: Fleet[] = [
    ...(['dugout', 'rowingBoat', 'skiff'] as const).map(kind => {
      const mine = moored.filter(boat => boat.kind === kind).map(({ spot }) => spot)
      return { model: { dugout, rowingBoat, skiff }[kind], spots: mine, dyes: mine.map(() => new Color(random.pick(PAINTS))) }
    }),
    { model: tinShack, spots: huts }, { model: rustyHut, spots: sheds },
    // These two models come with a patch of ground, which is cut off.
    { model: cut(slumHouse, 'y', 0.35, 99), spots: houses }, { model: cut(shackRow, 'y', 0.3, 99), spots: rows },
    { model: dockCrane, spots: cranes.map(([bank, at]) => put(onBank(bank, at, 5), QUAY.height, (bank === 'near' ? 20 : 200) + at % 50, 1.5)) },
    { model: barge, spots: [[midway - 150, -92], [midway - 200, -95], [midway - 245, 84], [midway + 260, -95], [midway - 320, -100], [midway + 120, 80], [midway - 95, 88]].map(([at, aside]) => put(onRiver(at!, aside! * wider), -4.5, 90)) },
    { model: trawler, spots: [[midway - 265, -98], [midway - 60, 82], [midway - 420, -104], [midway - 285, -94], [midway + 80, -84], [midway - 180, 92]].map(([at, aside]) => put(onRiver(at!, aside! * wider), -2.4, -90)) },
  ]
  for (const { model, spots, dyes } of fleets) {
    still.add(scatter(model, spots, dyes))
    await rest()
  }

  const launch = (original: Object3D, at: number, aside: number, speed: number, sunk: number, turned: number, scale = 1): Sailing => {
    const boat = new Group().add(original.clone())
    boat.scale.setScalar(scale)
    boat.traverse(part => { if (part instanceof Mesh) part.receiveShadow = true })
    return { boat, along: at, aside: aside * wider, speed, sunk, turned, stretch: SEEN }
  }
  const sailing = [
    launch(steamTug, midway - 170, 20, 1.9, -3.2, -90), launch(steamTug, midway + 170, -30, -1.7, -3.2, 90), launch(trawler, midway - 330, -22, 2.2, -2.4, -90), launch(freighter, midway + 250, -24, 1.2, -5.5, 90, 0.8),
    // Long wooden boats like the ones on the Niger.
    ...Array.from({ length: 12 }, () => launch(dugout, along(), lane(85), random.pick([-1, 1]) * random.between(0.9, 1.6), -0.4, 90, random.between(2.2, 3))),
    ...Array.from({ length: 26 }, () => launch(dugout, along(), lane(80), random.pick([-1, 1]) * random.between(0.7, 1.3), -0.25, 90, random.between(1.1, 1.7))),
    ...Array.from({ length: 10 }, () => launch(skiff, along(), lane(78), random.pick([-1, 1]) * random.between(0.5, 1), -0.25, 0, 1.2)),
  ]
  return { still, sailing }
}

/** Moves the boats on by some seconds. */
export const sail = (sailing: Sailing[], seconds: number, clock: number) => {
  for (const ship of sailing) {
    ship.along += ship.speed * seconds
    const { from, to } = ship.stretch
    if (ship.along > to) ship.along = from
    if (ship.along < from) ship.along = to
    const { x, z, turn } = onRiver(ship.along, ship.aside)
    ship.boat.position.copy(new Vector3(x, ship.sunk + Math.sin(clock * 0.9 + ship.aside) * 0.06, z))
    ship.boat.rotation.set(0, (turn + ship.turned) * Math.PI / 180, Math.sin(clock * 0.7 + ship.aside) * 0.012)
  }
}
