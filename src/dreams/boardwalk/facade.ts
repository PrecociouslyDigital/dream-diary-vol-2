import { dice } from '../../engine/kit.ts'

export const BAY = 4
export const STOREY = 3.4

export type Tint = 'white' | 'warm' | 'green' | 'pink' | 'blue'

/** What fills one bay of one storey. */
export type Front =
  | { kind: 'shop'; tint: Tint; seed: number; cover: 'awning' | 'lamps' | 'none' }
  | { kind: 'shutter'; graffiti: boolean }
  | { kind: 'window'; lit: Tint | 'dark'; aircon: 'clean' | 'rusted' | 'none' }

export type Facade = { storeys: readonly (readonly Front[])[] }

export const planFacade = (seed: number, bays: number, storeys: number, busy: number): Facade => {
  const random = dice(seed)
  const tint = () => random.pick(['white', 'white', 'white', 'warm', 'warm', 'green', 'pink', 'blue'])
  const front = (): Front => {
    const roll = random.roll()
    if (roll < busy) return { kind: 'shop', tint: tint(), seed: Math.floor(random.roll() * 1e6), cover: random.pick(['awning', 'lamps', 'none', 'none']) }
    if (roll < busy + 0.14) return { kind: 'shutter', graffiti: random.chance(0.4) }
    return { kind: 'window', lit: random.chance(0.55) ? tint() : 'dark', aircon: random.pick(['clean', 'rusted', 'none']) }
  }
  return { storeys: Array.from({ length: storeys }, () => Array.from({ length: bays }, front)) }
}
