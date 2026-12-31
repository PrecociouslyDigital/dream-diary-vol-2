import { dice } from '../../engine/kit.ts'

export const BAY = 4
export const STOREY = 3.4

export type Tint = 'white' | 'warm' | 'green'
export type Paint = 'bottle green' | 'oxblood' | 'navy' | 'black' | 'walnut'

/** What a shop sells. */
export const TRADES = ['bakery', 'coffee', 'restaurant', 'clothes', 'odds and ends'] as const
export type Trade = (typeof TRADES)[number]

const LIT: Partial<Record<Trade, Tint>> = { bakery: 'warm', coffee: 'warm', restaurant: 'warm', clothes: 'white' }

/** What fills one bay of one storey. */
export type Front =
  | { kind: 'shop'; trade: Trade; tint: Tint; paint: Paint; seed: number; hasAwning: boolean }
  /** The windowless shop at the end of the climb. */
  | { kind: 'dream shop' }
  | { kind: 'boarded shop'; paint: Paint; seed: number }
  | { kind: 'windows'; lit: readonly [Tint | 'dark', Tint | 'dark'] }

export type Facade = readonly (readonly Front[])[]

export const planFacade = (seed: number, bays: number, storeys: number, busy: number): Facade => {
  const random = dice(seed)
  const tint = () => random.pick(['white', 'white', 'warm', 'warm', 'warm', 'green'])
  const front = (): Front => {
    const roll = random.roll()
    const paint = random.pick(['bottle green', 'oxblood', 'navy', 'black', 'walnut'])
    const pane = () => random.chance(0.3) ? tint() : 'dark'
    if (roll < busy) {
      const [light, seed] = [tint(), Math.floor(random.roll() * 1e6)]
      const trade = TRADES[seed % TRADES.length]!
      return { kind: 'shop', trade, tint: LIT[trade] ?? light, paint, seed, hasAwning: random.chance(0.3) }
    }
    if (roll < busy * 1.2) return { kind: 'boarded shop', paint, seed: Math.floor(random.roll() * 1e6) }
    return { kind: 'windows', lit: [pane(), pane()] }
  }
  return Array.from({ length: storeys }, () => Array.from({ length: bays }, front))
}
