import type { AnyScene } from './dream.ts'

const canvas = document.querySelector('canvas')!
const filled = new Map<AnyScene, number>()
let waitingFor: readonly AnyScene[] = []

const drawBar = () => {
  if (waitingFor.length === 0) return
  const loaded = waitingFor.reduce((sum, scene) => sum + (filled.get(scene) ?? 0), 0) / waitingFor.length
  document.documentElement.style.setProperty('--loaded', String(Math.max(0.02, loaded)))
}

/** The black screen with a loading bar. */
export const loadingScreen = {
  /** Covers the game. The bar tracks how far these scenes have loaded. */
  show(scenes: readonly AnyScene[]) {
    waitingFor = [...new Set(scenes)]
    document.documentElement.dataset['scene'] = 'loading'
    drawBar()
    // Without this reflow, the bar would slide back from where it was last time.
    void canvas.offsetWidth
    canvas.classList.remove('awake')
  },
  /** `amount` runs from 0 to 1. The bar never goes back. */
  fill(scene: AnyScene, amount: number) {
    filled.set(scene, Math.max(amount, filled.get(scene) ?? 0))
    drawBar()
  },
  /** Uncovers the game. */
  hide() {
    waitingFor = []
    canvas.classList.add('awake')
  },
}
