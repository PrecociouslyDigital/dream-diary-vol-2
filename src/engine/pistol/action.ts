import { match } from 'ts-pattern'

/** Seconds for each movement of the slide and magazine. */
const CHECK = { back: 0.24, hold: 0.16, front: 0.2 }
const SWAP = { out: 0.62, in: 0.55 }
export const CYCLE = 0.09
/** When the spent case leaves, as a share of the cycle. */
const EJECTS = 0.35

export type Slide =
  | { kind: 'closed' }
  | { kind: 'opening' | 'closing'; back: number }
  /** It closes after `left` seconds, or once the player lets go if that is later. */
  | { kind: 'held open'; left: number }
  | { kind: 'cycling'; for: number }
export type Pistol = {
  /** A round is in the chamber. */
  isLoaded: boolean
  slide: Slide
  /** `out` runs from 0 in the grip to 1 in front of the eye. */
  magazine: { rounds: number; out: number; towards: 'grip' | 'eye' }
}

export type Handling = {
  isFiring: boolean
  /** The magazine key was pressed. */
  isSwapping: boolean
  /** The press check key was pressed. */
  isChecking: boolean
  /** The press check key is still down. */
  isHolding: boolean
}
export const IDLE: Handling = { isFiring: false, isSwapping: false, isChecking: false, isHolding: false }

export type PistolEvent = 'fired' | 'case out' | 'slide back' | 'slide forward' | 'magazine out' | 'magazine in'

/** A pistol ready to fire. `rounds` are those in the magazine, on top of the one in the chamber. */
export const loaded = (rounds: number): Pistol => ({ isLoaded: true, slide: { kind: 'closed' }, magazine: { rounds, out: 0, towards: 'grip' } })
/** The same pistol partway through a press check, with the slide back. It closes after `left` seconds. */
export const midCheck = (rounds: number, left: number): Pistol => ({ ...loaded(rounds), slide: { kind: 'held open', left } })

const isIn = ({ magazine }: Pistol) => magazine.out === 0 && magazine.towards === 'grip'

/** Closes the slide, which takes a round from the magazine if it is in the grip and has one. */
const chamber = (pistol: Pistol): Pistol => isIn(pistol) && pistol.magazine.rounds > 0
  ? { ...pistol, isLoaded: true, slide: { kind: 'closed' }, magazine: { ...pistol.magazine, rounds: pistol.magazine.rounds - 1 } }
  : { ...pistol, slide: { kind: 'closed' } }

const moveMagazine = ({ magazine }: Pistol, seconds: number, isSwapping: boolean): { magazine: Pistol['magazine']; events: PistolEvent[] } => {
  const towards = isSwapping ? magazine.towards === 'grip' ? 'eye' : 'grip' : magazine.towards
  const out = towards === 'eye' ? Math.min(1, magazine.out + seconds / SWAP.out) : Math.max(0, magazine.out - seconds / SWAP.in)
  return {
    magazine: { ...magazine, towards, out },
    events: [...magazine.out === 0 && out > 0 ? ['magazine out' as const] : [], ...magazine.out > 0 && out === 0 ? ['magazine in' as const] : []],
  }
}

type Step = { pistol: Pistol; events: PistolEvent[] }
const moveSlide = (pistol: Pistol, seconds: number, { isFiring, isChecking, isHolding }: Handling): Step => {
  const become = (slide: Slide, ...events: PistolEvent[]): Step => ({ pistol: { ...pistol, slide }, events })
  return match(pistol.slide)
    .returnType<Step>()
    .with({ kind: 'closed' }, () =>
      isFiring && pistol.isLoaded ? { pistol: { ...pistol, isLoaded: false, slide: { kind: 'cycling', for: 0 } }, events: ['fired'] }
      : isChecking ? become({ kind: 'opening', back: 0 }, 'slide back')
      : become(pistol.slide))
    .with({ kind: 'opening' }, ({ back }) => {
      const further = back + seconds / CHECK.back
      return become(further >= 1 ? { kind: 'held open', left: CHECK.hold } : { kind: 'opening', back: further })
    })
    .with({ kind: 'held open' }, ({ left }) => left <= 0 && !isHolding
      ? become({ kind: 'closing', back: 1 }, 'slide forward')
      : become({ kind: 'held open', left: left - seconds }))
    .with({ kind: 'closing' }, ({ back }) => {
      const less = back - seconds / CHECK.front
      return become(less <= 0 ? { kind: 'closed' } : { kind: 'closing', back: less })
    })
    .with({ kind: 'cycling' }, slide => {
      const later = slide.for + seconds
      const events: PistolEvent[] = slide.for < CYCLE * EJECTS && later >= CYCLE * EJECTS ? ['case out'] : []
      return later >= CYCLE ? { pistol: chamber(pistol), events } : become({ kind: 'cycling', for: later }, ...events)
    })
    .exhaustive()
}

/** Advances the pistol by one frame. The slide and the magazine move independently. */
export const operate = (pistol: Pistol, seconds: number, handling: Handling): Step => {
  const { pistol: moved, events } = moveSlide(pistol, seconds, handling)
  const swap = moveMagazine(moved, seconds, handling.isSwapping)
  return { pistol: { ...moved, magazine: swap.magazine }, events: [...events, ...swap.events] }
}

/** How far back the slide is, from 0 to 1, for a press check and for a shot. */
export const slideAt = ({ slide }: Pistol): { peek: number; cycle: number } => match(slide)
  .with({ kind: 'closed' }, () => ({ peek: 0, cycle: 0 }))
  .with({ kind: 'opening' }, { kind: 'closing' }, ({ back }) => ({ peek: back, cycle: 0 }))
  .with({ kind: 'held open' }, () => ({ peek: 1, cycle: 0 }))
  .with({ kind: 'cycling' }, slide => ({ peek: 0, cycle: Math.sin(Math.min(1, slide.for / CYCLE) * Math.PI) }))
  .exhaustive()
