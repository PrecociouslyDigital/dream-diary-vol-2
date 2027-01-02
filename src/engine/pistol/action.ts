import { match } from 'ts-pattern'

/** Seconds for each movement of the slide and magazine. */
const CHECK = { back: 0.24, hold: 0.16, front: 0.2 }
const SWAP = { out: 0.62, in: 0.55 }
export const CYCLE = 0.09
/** Seconds to pull the slide all the way back by hand, and for it to spring shut. */
const RACK = { back: 0.17, front: 0.07 }
/** When the spent case leaves, as a share of the cycle. */
const EJECTS = 0.35

export type Slide =
  | { kind: 'closed' }
  | { kind: 'opening' | 'closing'; back: number }
  /** It closes after `left` seconds, or once the player lets go if that is later. */
  | { kind: 'held open'; left: number }
  | { kind: 'cycling'; for: number }
  /** Pulled all the way back by hand. */
  | { kind: 'racking'; for: number }
  /** An empty magazine holds it all the way back. */
  | { kind: 'locked' }
  /** It springs shut, and loads a round if there is one. */
  | { kind: 'released'; for: number }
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
  /** The key that works the slide was pressed. */
  isRacking: boolean
}
export const IDLE: Handling = { isFiring: false, isSwapping: false, isChecking: false, isHolding: false, isRacking: false }

export type PistolEvent = 'fired' | 'case out' | 'round out' | 'slide back' | 'slide forward' | 'magazine out' | 'magazine in'

/** A pistol ready to fire. `rounds` are those in the magazine, on top of the one in the chamber. */
export const loaded = (rounds: number): Pistol => ({ isLoaded: true, slide: { kind: 'closed' }, magazine: { rounds, out: 0, towards: 'grip' } })
/** The same pistol partway through a press check, with the slide back. It closes after `left` seconds. */
export const midCheck = (rounds: number, left: number): Pistol => ({ ...loaded(rounds), slide: { kind: 'held open', left } })

const isIn = ({ magazine }: Pistol) => magazine.out === 0 && magazine.towards === 'grip'
/** An empty magazine in the grip stops the slide from closing. */
const isHeldBack = (pistol: Pistol) => isIn(pistol) && pistol.magazine.rounds === 0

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
const moveSlide = (pistol: Pistol, seconds: number, { isFiring, isChecking, isHolding, isRacking }: Handling): Step => {
  const become = (slide: Slide, ...events: PistolEvent[]): Step => ({ pistol: { ...pistol, slide }, events })
  return match(pistol.slide)
    .returnType<Step>()
    .with({ kind: 'closed' }, () =>
      isFiring && pistol.isLoaded ? { pistol: { ...pistol, isLoaded: false, slide: { kind: 'cycling', for: 0 } }, events: ['fired'] }
      : isRacking ? become({ kind: 'racking', for: 0 }, 'slide back')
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
      if (later < CYCLE) return become({ kind: 'cycling', for: later }, ...events)
      return isHeldBack(pistol) ? become({ kind: 'locked' }, ...events) : { pistol: chamber(pistol), events }
    })
    .with({ kind: 'racking' }, slide => {
      const later = slide.for + seconds
      if (later < RACK.back) return become({ kind: 'racking', for: later })
      const emptied: Pistol = { ...pistol, isLoaded: false }
      const out: PistolEvent[] = pistol.isLoaded ? ['round out'] : []
      return isHeldBack(pistol)
        ? { pistol: { ...emptied, slide: { kind: 'locked' } }, events: out }
        : { pistol: { ...emptied, slide: { kind: 'released', for: 0 } }, events: [...out, 'slide forward'] }
    })
    .with({ kind: 'locked' }, () => isRacking ? become({ kind: 'released', for: 0 }, 'slide forward') : become(pistol.slide))
    .with({ kind: 'released' }, slide => {
      const later = slide.for + seconds
      return later >= RACK.front ? { pistol: chamber(pistol), events: [] } : become({ kind: 'released', for: later })
    })
    .exhaustive()
}

/** Advances the pistol by one frame. The slide and the magazine move independently. */
export const operate = (pistol: Pistol, seconds: number, handling: Handling): Step => {
  const { pistol: moved, events } = moveSlide(pistol, seconds, handling)
  const swap = moveMagazine(moved, seconds, handling.isSwapping)
  return { pistol: { ...moved, magazine: swap.magazine }, events: [...events, ...swap.events] }
}

/** How far back the slide is, from 0 to 1, for a press check and for a full stroke. */
export const slideAt = ({ slide }: Pistol): { peek: number; cycle: number } => match(slide)
  .with({ kind: 'closed' }, () => ({ peek: 0, cycle: 0 }))
  .with({ kind: 'opening' }, { kind: 'closing' }, ({ back }) => ({ peek: back, cycle: 0 }))
  .with({ kind: 'held open' }, () => ({ peek: 1, cycle: 0 }))
  .with({ kind: 'racking' }, slide => ({ peek: 0, cycle: Math.min(1, slide.for / RACK.back) ** 0.7 }))
  .with({ kind: 'locked' }, () => ({ peek: 0, cycle: 1 }))
  .with({ kind: 'released' }, slide => ({ peek: 0, cycle: 1 - Math.min(1, slide.for / RACK.front) ** 2 }))
  .with({ kind: 'cycling' }, slide => ({ peek: 0, cycle: Math.sin(Math.min(1, slide.for / CYCLE) * Math.PI) }))
  .exhaustive()
