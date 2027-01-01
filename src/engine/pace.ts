/** How many milliseconds loading runs before it yields the thread. */
const TURN = { waiting: 40, playing: 4 }
type Pace = keyof typeof TURN

let pace: Pace = 'waiting'
export const setPace = (wanted: Pace) => { pace = wanted }
export const isSomeonePlaying = () => pace === 'playing'

let began = 0
const later = () => new Promise<void>(resolve => setTimeout(resolve))
const afterNextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve)))

const waitForTurn = async () => {
  if (performance.now() - began < TURN[pace]) return
  await (pace === 'playing' ? afterNextFrame() : later())
  began = performance.now()
}

let line = Promise.resolve()
/** Call this between the small steps of slow work, so that the game stays smooth. It only yields once loading has used up its turn. */
export const rest = (): Promise<void> => line = line.then(waitForTurn)
