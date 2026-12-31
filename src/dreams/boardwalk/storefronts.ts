import { match } from 'ts-pattern'
import type { ModelId } from '../../../assets.manifest.ts'
import type { Metres } from '../../engine/dream.ts'
import { dice, type Placement } from '../../engine/kit.ts'
import type { Trade } from './facade.ts'

/** In a room, the street is towards +z and x = 0 is the middle of the window. */
export const ROOM = { width: 3.3, height: 2.65, front: -0.35, depth: 2.6 }
const BACK = ROOM.front - ROOM.depth

/** `shade` is how much of the room's light reaches it. */
type Paintwork = { colour: string; shade: number }
export type Panel = Paintwork & { size: Metres; at: Metres }
export const WINDOW_MODELS = [
  'pretzel', 'loaf', 'baguette', 'croissant', 'cake', 'breadBasket', 'espressoMachine', 'espressoSign', 'cup', 'cafeBoard', 'stool', 'cafeTable', 'cafeChair',
  'wineBottle', 'wineGlass', 'copperLamp', 'openSign', 'dressForm', 'beadedDress', 'printDress', 'shirt', 'handbag',
] as const satisfies readonly ModelId[]
export type WindowModel = (typeof WINDOW_MODELS)[number]
export const GLOWING: ReadonlySet<WindowModel> = new Set(['openSign'])
/** `dye` multiplies the model's own colours, and `lift` brightens a dark one. */
export type Prop = Placement & { model: WindowModel; dye?: string; lift?: number }
export type Interior = { shell: readonly Panel[]; panels: readonly Panel[]; props: readonly Prop[]; lights: readonly { size: Metres; at: Metres }[] }

type Dice = ReturnType<typeof dice>
const along = (from: number, to: number, count: number) => Array.from({ length: count }, (_, i) => from + (to - from) * (count === 1 ? 0.5 : i / (count - 1)))

const shell = (wall: string, floor: string): Panel[] => [
  { colour: wall, shade: 0.62, size: [ROOM.width, ROOM.height, 0.05], at: [0, ROOM.height / 2, BACK] },
  ...[-1, 1].map((side): Panel => ({ colour: wall, shade: 0.48, size: [0.05, ROOM.height, ROOM.depth], at: [side * ROOM.width / 2, ROOM.height / 2, BACK + ROOM.depth / 2] })),
  { colour: wall, shade: 0.7, size: [ROOM.width, 0.05, ROOM.depth], at: [0, ROOM.height, BACK + ROOM.depth / 2] },
  { colour: floor, shade: 0.4, size: [ROOM.width, 0.05, ROOM.depth], at: [0, 0.02, BACK + ROOM.depth / 2] },
]
const TUBES: Interior['lights'] = [-0.9, -2].map(z => ({ size: [1.3, 0.05, 0.12], at: [0, ROOM.height - 0.08, z] }))

const board = (colour: string, width: number, depth: number, at: Metres): Panel => ({ colour, shade: 0.6, size: [width, 0.035, depth], at: [at[0], at[1] - 0.0175, at[2]] })
const counter = (front: string, top: string, width: number, height: number, [x, , z]: Metres): Panel[] => [
  { colour: front, shade: 0.45, size: [width, height, 0.5], at: [x, height / 2, z] }, board(top, width + 0.06, 0.58, [x, height + 0.035, z]),
]

const lamps = (spots: readonly (readonly [x: number, z: number])[], drop: number) => ({
  props: spots.map(([x, z]): Prop => ({ model: 'copperLamp', at: [x, ROOM.height - drop, z], scale: 0.7 })),
  panels: spots.map(([x, z]): Panel => ({ colour: '#15110e', shade: 0.4, size: [0.012, drop - 0.26, 0.012], at: [x, ROOM.height - (drop - 0.26) / 2, z] })),
  lights: spots.map(([x, z]) => ({ size: [0.1, 0.05, 0.1] as const, at: [x, ROOM.height - drop + 0.02, z] as const })),
})

/** Lays a pretzel flat. */
const LYING = { turn: [-75, 0, 0], scale: 0.08 } as const

const bakery = (random: Dice): Interior => {
  const wood = '#b98552'
  const tiers = [{ y: 0.7, z: -0.55 }, { y: 0.86, z: -0.75 }, { y: 1.02, z: -0.95 }]
  const shelves = [1.15, 1.5, 1.85]
  const kinds = random.pick([['croissant', 'cake', 'loaf'], ['cake', 'croissant', 'loaf'], ['croissant', 'pretzel', 'loaf']] as const)
  const inWindow = tiers.flatMap(({ y, z }, i) => {
    const kind = kinds[i]!
    const spacing = { croissant: 0.25, loaf: 0.36, cake: 0.32, pretzel: 0.24 }[kind]
    return along(-1.35, 1.35, Math.floor(2.7 / spacing)).filter(() => random.chance(0.9))
      .map((x): Prop => ({ model: kind, at: [x, y, z], turn: [0, random.between(-20, 20), 0], scale: 1.2, ...kind === 'pretzel' ? LYING : {} }))
  })
  const onShelves = shelves.flatMap((y, i) => i === 1
    ? [0.16, 0.28, 0.4].flatMap(out => along(-1.1, 1.1, 4).filter(() => random.chance(0.85)).map((x): Prop => ({ model: 'baguette', at: [x, y, BACK + out], turn: [0, random.between(-5, 5), 0] })))
    : along(-1.3, 1.3, 8).filter(() => random.chance(0.85)).map((x): Prop => ({ model: 'loaf', at: [x, y, BACK + 0.25], turn: [0, random.between(-25, 25), 0], scale: 1.15 })))
  return {
    shell: shell('#ecd3a6', '#a07a52'),
    panels: [
      ...tiers.map(({ y, z }) => board(wood, 3, 0.24, [0, y, z])),
      { colour: '#d8b98a', shade: 0.5, size: [3, 0.7, 0.03], at: [0, 0.35, -0.9] },
      ...shelves.map(y => board(wood, 2.9, 0.5, [0, y, BACK + 0.27])), ...counter('#8c5f3a', '#e6d5b8', 2, 0.92, [-0.4, 0, -1.95]),
    ],
    props: [...inWindow, ...onShelves, { model: 'breadBasket', at: [0.25, 0.955, -1.95], turn: [0, 30, 0] }, { model: 'breadBasket', at: [-1.05, 0.955, -1.95], turn: [0, 200, 0], scale: 0.9 }],
    lights: TUBES,
  }
}

const seats = (model: WindowModel, [x, z]: readonly [number, number], out: number, angles: readonly number[]): Prop[] => angles.map(degrees => {
  const radians = degrees * Math.PI / 180
  return { model, at: [x + Math.sin(radians) * out, 0.045, z + Math.cos(radians) * out], turn: [0, degrees + 180, 0] }
})

const coffee = (random: Dice): Interior => {
  const side = random.pick([-1, 1])
  const table = [side * 0.85, -1.05] as const
  const hung = lamps([[-0.85, -1.05], [0.85, -1.05]], 0.5)
  return {
    shell: shell('#7d8a72', '#6d5139'),
    panels: [
      ...hung.panels, ...counter('#4a3424', '#c9a578', 2.7, 0.98, [0, 0, -2.2]),
      board('#8a6543', 2.4, 0.24, [0, 1.5, BACK + 0.15]), board('#8a6543', 0.8, 0.5, [-side * 0.95, 0.66, -0.75]),
    ],
    props: [
      ...hung.props,
      { model: 'espressoMachine', at: [side * 0.55, 1.015, -2.2] },
      { model: 'espressoSign', at: [0, 1.76, BACK + 0.06], dye: '#ffe3b8', lift: 9 },
      ...along(-1.1, 1.1, 12).filter(() => random.chance(0.8)).map((x): Prop => ({ model: 'cup', at: [x, 1.5, BACK + 0.15], turn: [0, random.between(-40, 40), 0] })),
      { model: 'cup', at: [-side * 0.3, 1.015, -2.1], turn: [0, 60, 0] },
      { model: 'cafeBoard', at: [-side * 0.95, 0.66, -0.75], turn: [0, side * 12, 0], scale: 0.85 },
      { model: 'cafeTable', at: [table[0], 0.045, table[1]] }, ...seats('stool', table, 0.55, [80, -75]),
      { model: 'cup', at: [table[0] + 0.1, 0.785, table[1] + 0.12], turn: [0, 140, 0] },
    ],
    lights: hung.lights,
  }
}

const restaurant = (random: Dice): Interior => {
  const tables = [[-0.85, -1.15], [0.85, -1.15]] as const
  const hung = lamps(tables, 0.95)
  const racks = [1, 1.33]
  return {
    shell: shell('#8e4a3c', '#5b4030'),
    panels: [
      ...hung.panels, { colour: '#4b2d22', shade: 0.6, size: [ROOM.width, 0.95, 0.04], at: [0, 0.475, BACK + 0.04] },
      ...racks.map(y => board('#4b2d22', 2.4, 0.18, [0, y, BACK + 0.12])),
    ],
    props: [
      ...hung.props,
      ...tables.flatMap(([x, z]): Prop[] => {
        const facing = random.between(-25, 25)
        return [
          { model: 'cafeTable', at: [x, 0.045, z] }, ...seats('cafeChair', [x, z], 0.52, [90 + facing, -90 + facing]),
          { model: 'wineBottle', at: [x + 0.03, 0.785, z - 0.12] }, { model: 'wineGlass', at: [x - 0.17, 0.785, z + 0.06] }, { model: 'wineGlass', at: [x + 0.18, 0.785, z + 0.04] },
        ]
      }),
      ...racks.flatMap(y => along(-1.1, 1.1, 14).filter(() => random.chance(0.75)).map((x): Prop => ({ model: 'wineBottle', at: [x, y, BACK + 0.12], turn: [0, random.between(0, 360), 0], ...random.chance(0.3) ? { dye: '#ffe08a' } : {} }))),
      { model: 'openSign', at: [0.3, 1.7, BACK + 0.05], scale: 1.8 },
    ],
    lights: hung.lights,
  }
}

const DYES = ['#ff6a52', '#ffd257', '#8fd6a0', '#8fb6ff', '#ffffff', '#f2a7d0', '#c9a37a', '#5c5c66'] as const

const clothes = (random: Dice): Interior => {
  const STAGE = 0.35
  const RAIL = 1.62
  const forms = [-1, 0.05, 1.05].flatMap((x, i): Prop[] => {
    const at: Metres = [x + random.between(-0.08, 0.08), STAGE, -0.85 - (i % 2) * 0.2]
    const turn: Metres = [0, random.between(-28, 28), 0]
    const worn = random.pick(['beadedDress', 'printDress', 'printDress'])
    return [{ model: 'dressForm', at, turn, scale: 0.95 }, { model: worn, at: [at[0], at[1] + 0.42, at[2]], turn, dye: random.pick(DYES) }]
  })
  return {
    shell: shell('#e3d6d4', '#8d7a6c'),
    panels: [
      { colour: '#cbb9b2', shade: 0.6, size: [3.1, STAGE, 0.95], at: [0, STAGE / 2, -0.9] },
      { colour: '#2b2b2e', shade: 0.6, size: [2.7, 0.03, 0.03], at: [0, RAIL, BACK + 0.5] }, board('#f0e8e2', 2.6, 0.3, [0, 1.95, BACK + 0.2]),
      ...[-1.33, 1.33].map((x): Panel => ({ colour: '#2b2b2e', shade: 0.6, size: [0.03, RAIL, 0.03], at: [x, RAIL / 2, BACK + 0.5] })),
    ],
    props: [
      ...forms,
      ...along(-1.2, 1.2, 15).filter(() => random.chance(0.88)).map((x): Prop => ({ model: 'shirt', at: [x, RAIL - 0.72, BACK + 0.5], turn: [0, 78 + random.between(-8, 8), 0], dye: random.pick(DYES), lift: 9 })),
      ...along(-1, 1, 5).filter(() => random.chance(0.8)).map((x): Prop => ({ model: 'handbag', at: [x, 1.95, BACK + 0.2], turn: [0, random.between(-20, 20), 0], dye: random.pick(DYES) })),
    ],
    lights: TUBES,
  }
}

const GOODS = ['#c8452e', '#e0a030', '#3b7a57', '#2f5d9b', '#e8e0cc', '#b04a7a', '#6d4a2f', '#58a6a6'] as const
const oddsAndEnds = (random: Dice): Interior => {
  const wall = random.pick(['#d8d4c4', '#c9d3cf', '#d9c3a6', '#b9c4c9'])
  const panels: Panel[] = []
  for (let shelf = 0; shelf < 4; shelf++) {
    const height = 0.35 + shelf * 0.52
    panels.push({ colour: '#8a8a86', shade: 0.5, size: [ROOM.width - 0.1, 0.03, 0.4], at: [0, height, BACK + 0.25] })
    for (let x = -ROOM.width / 2 + 0.2; x < ROOM.width / 2 - 0.15;) {
      const [width, tall] = [random.between(0.1, 0.26), random.between(0.16, 0.4)]
      if (random.chance(0.86)) panels.push({ colour: random.pick(GOODS), shade: 0.72, size: [width * 0.9, tall, 0.26], at: [x, height + tall / 2, BACK + 0.28] })
      x += width
    }
  }
  return { shell: shell(wall, '#77706a'), panels, props: [], lights: TUBES }
}

/** What is seen through a shop's window. */
export const furnish = (trade: Trade, seed: number): Interior => {
  const random = dice(seed)
  return match(trade)
    .with('bakery', () => bakery(random))
    .with('coffee', () => coffee(random))
    .with('restaurant', () => restaurant(random))
    .with('clothes', () => clothes(random))
    .with('odds and ends', () => oddsAndEnds(random))
    .exhaustive()
}
