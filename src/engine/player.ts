import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import type { Shot } from './dream.ts'
import { Body, type Gate, type Leap, type Solid } from './physics.ts'

const EYES = 1.62
const STRIDE = 1.5
const DOUBLE_TAP = 300

/** How someone moves, in metres and seconds. */
export type Gait = {
  walk: number
  run: number
  /** Running is held on shift, or started by tapping forwards twice. */
  runBy: 'shift' | 'double tap'
  /** Creeping is held on shift. */
  creep?: { speed: number; eyes: number }
  leap?: Leap
}
export const STROLL: Gait = { walk: 2.6, run: 5, runBy: 'shift' }

export type Click = 'left' | 'right'

/** First-person movement and camera. */
export class Player {
  readonly #camera: PerspectiveCamera
  readonly #keys = new Set<string>()
  readonly #listeners = new AbortController()
  readonly #velocity = new Vector3()
  readonly #gait: Gait
  readonly #fov: number
  readonly #clicks: Click[] = []
  #body: Body
  #eyes = EYES
  #isRunning = false
  #lastTap = 0
  #yaw: number
  #pitch: number
  #walked = 0

  constructor(camera: PerspectiveCamera, canvas: HTMLElement, place: { solids: readonly Solid[]; gates?: readonly Gate[]; gait?: Gait }, shot: Shot) {
    this.#camera = camera
    this.#gait = place.gait ?? STROLL
    this.#fov = shot.fov
    this.#body = new Body(place.solids, shot.feet, place.gates)
    this.#yaw = MathUtils.degToRad(shot.yaw)
    this.#pitch = MathUtils.degToRad(shot.pitch)
    camera.fov = shot.fov
    camera.rotation.order = 'YXZ'
    camera.updateProjectionMatrix()
    this.#look()

    const { signal } = this.#listeners
    addEventListener('keydown', e => {
      if (e.code === 'KeyW' && !e.repeat) {
        if (e.timeStamp - this.#lastTap < DOUBLE_TAP) this.#isRunning = true
        this.#lastTap = e.timeStamp
      }
      this.#keys.add(e.code)
    }, { signal })
    addEventListener('mousedown', e => {
      if (document.pointerLockElement === canvas) this.#clicks.push(e.button === 2 ? 'right' : 'left')
    }, { signal })
    addEventListener('contextmenu', e => e.preventDefault(), { signal })
    addEventListener('keyup', e => this.#keys.delete(e.code), { signal })
    addEventListener('blur', () => this.#keys.clear(), { signal })
    addEventListener('mousemove', e => {
      if (document.pointerLockElement !== canvas) return
      this.#yaw -= e.movementX * 0.0022
      this.#pitch = MathUtils.clamp(this.#pitch - e.movementY * 0.0022, -1.55, 1.55)
    }, { signal })
  }

  /** The clicks since this was last asked. */
  takeClicks(): Click[] { return this.#clicks.splice(0) }

  get isCreeping(): boolean { return this.#gait.creep !== undefined && this.#isHeld('ShiftLeft', 'ShiftRight') }
  get isRunning(): boolean {
    // Ctrl+W closes the tab, unless the game is full screen and the browser lets it keep the shortcut.
    return !this.isCreeping && (this.#gait.runBy === 'shift' ? this.#isHeld('ShiftLeft', 'ShiftRight') : this.#isRunning || (document.fullscreenElement !== null && this.#isHeld('ControlLeft')))
  }

  get feet(): Vector3 { return this.#body.feet }
  get eye(): PerspectiveCamera { return this.#camera }
  get pose(): Shot {
    const { x, y, z } = this.feet
    return { feet: [x, y, z], yaw: MathUtils.radToDeg(this.#yaw), pitch: MathUtils.radToDeg(this.#pitch), fov: this.#fov }
  }
  get looking(): Vector3 { return this.#camera.getWorldDirection(new Vector3()) }
  get metresWalked(): number { return this.#walked }

  #isHeld(...codes: string[]) { return codes.some(c => this.#keys.has(c)) }

  #axis(minus: readonly string[], plus: readonly string[]) {
    const held = (codes: readonly string[]) => Number(codes.some(c => this.#keys.has(c)))
    return held(plus) - held(minus)
  }

  #look() {
    const sway = Math.sin(this.#walked / STRIDE * Math.PI * 2) * 0.022
    this.#camera.position.copy(this.feet).add(new Vector3(0, this.#eyes + sway, 0))
    this.#camera.rotation.set(this.#pitch, this.#yaw, 0)
  }

  update(seconds: number) {
    if (!this.#isHeld('KeyW')) this.#isRunning = false
    const { walk, run, creep, leap } = this.#gait
    const pace = this.isCreeping && creep ? creep.speed : this.isRunning ? run : walk
    const ease = 1 - Math.exp(-14 * seconds)
    this.#eyes += ((this.isCreeping && creep ? creep.eyes : EYES) - this.#eyes) * ease
    const isStretched = this.#gait.runBy === 'double tap' && this.isRunning
    this.#camera.fov += (this.#fov * (isStretched ? 1.12 : 1) - this.#camera.fov) * ease
    this.#camera.updateProjectionMatrix()
    const wanted = new Vector3(this.#axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']), 0, this.#axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']))
      .clampLength(0, 1)
      .multiplyScalar(pace)
      .applyAxisAngle(new Vector3(0, 1, 0), this.#yaw)
    this.#velocity.lerp(wanted, 1 - Math.exp(-10 * seconds))
    const before = this.feet.clone()
    this.#body.walk(this.#velocity, seconds, this.#isHeld('Space') ? leap : undefined)
    this.#walked += Math.hypot(this.feet.x - before.x, this.feet.z - before.z)
    this.#look()
  }

  /** Swings the player around an upright line, facing and all. */
  turnAbout(x: number, z: number, degrees: number) {
    const angle = MathUtils.degToRad(degrees)
    const [centre, up] = [new Vector3(x, 0, z), new Vector3(0, 1, 0)]
    this.#body.moveTo(this.feet.clone().sub(centre).applyAxisAngle(up, angle).add(centre))
    this.#velocity.applyAxisAngle(up, angle)
    this.#yaw += angle
    this.#look()
  }

  dispose() {
    this.#listeners.abort()
    this.#body.dispose()
  }
}
