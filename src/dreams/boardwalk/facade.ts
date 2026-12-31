import { dice } from '../../engine/kit.ts'

export const BAY = 4
export const STOREY = 3.4

export type Tint = 'white' | 'warm' | 'green'
export type Paint = 'bottle green' | 'oxblood' | 'navy' | 'black' | 'walnut'

/** What fills one bay of one storey. */
export type Front =
  | { kind: 'shop'; tint: Tint; paint: Paint; seed: number; hasAwning: boolean }
  /** The windowless shop at the end of the climb. */
  | { kind: 'dream shop' }
  /** A shop with its wooden boards up. */
  | { kind: 'boarded shop'; paint: Paint; seed: number }
  /** A pair of tall French windows. */
  | { kind: 'windows'; lit: readonly [Tint | 'dark', Tint | 'dark'] }

export type Facade = readonly (readonly Front[])[]

export const planFacade = (seed: number, bays: number, storeys: number, busy: number): Facade => {
  const random = dice(seed)
  const tint = () => random.pick(['white', 'white', 'warm', 'warm', 'warm', 'green'])
  const front = (): Front => {
    const roll = random.roll()
    const paint = random.pick(['bottle green', 'oxblood', 'navy', 'black', 'walnut'])
    const pane = () => random.chance(0.3) ? tint() : 'dark'
    if (roll < busy) return {
      kind: 'shop', tint: tint(), paint, seed: Math.floor(random.roll() * 1e6), hasAwning: random.chance(0.3),
    }
    if (roll < busy * 1.2) return { kind: 'boarded shop', paint, seed: Math.floor(random.roll() * 1e6) }
    return { kind: 'windows', lit: [pane(), pane()] }
  }
  return Array.from({ length: storeys }, () => Array.from({ length: bays }, front))
}
