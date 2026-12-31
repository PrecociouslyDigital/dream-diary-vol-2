import { MathUtils, Matrix4, Vector3, type PerspectiveCamera } from 'three'
import type { Shot } from './dream.ts'
import { settings } from './settings.ts'
import { Body, type Gate, type Leap, type Loose, type Solid } from './physics.ts'

const EYES = 1.62
/** Metres per step. */
const GENTLE_STRIDE = { walk: 1.4, run: 2 }
const BLOCKY_BOB = { reach: 0.1, metresPerStep: 1 / 0.6 }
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
  bob: 'gentle' | 'blocky'
}
export const STROLL: Gait = { walk: 2.6, run: 5, runBy: 'shift', bob: 'gentle' }

export type Click = 'left' | 'right'

/** The keys that are down right now. Share one between scenes, so that someone walking into the next one keeps walking. */
export const watchKeys = (): ReadonlySet<string> => {
  const down = new Set<string>()
  addEventListener('keydown', e => down.add(e.code))
  addEventListener('keyup', e => down.delete(e.code))
  addEventListener('blur', () => down.clear())
  return down
}

/** First-person movement and camera. */
export class Player {
  readonly #camera: PerspectiveCamera
  readonly #keys: ReadonlySet<string>
  readonly #listeners = new AbortController()
  readonly #velocity = new Vector3()
  readonly #gait: Gait
  readonly #fov: number
  readonly #clicks: Click[] = []
  readonly #pressed = new Set<Click>()
  readonly bob = new Matrix4()
  #bobSize = 0
  #body: Body
  #eyes = EYES
  #isRunning = false
  #lastTap = 0
  #yaw: number
  #pitch: number
  #walked = 0
  /** Steps taken, including a fraction of the current one. */
  #paces = 0

  constructor(camera: PerspectiveCamera, canvas: HTMLElement, place: { solids: readonly Solid[]; gates?: readonly Gate[]; loose?: readonly Loose[]; gait?: Gait }, shot: Shot, keys: ReadonlySet<string>) {
    this.#camera = camera
    this.#keys = keys
    this.#gait = place.gait ?? STROLL
    this.#fov = shot.fov
    this.#body = new Body(place.solids, shot.feet, place.gates, place.loose)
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
    }, { signal })
    addEventListener('mousedown', e => {
      if (document.pointerLockElement !== canvas) return
      const click = e.button === 2 ? 'right' : 'left'
      this.#clicks.push(click)
      this.#pressed.add(click)
    }, { signal })
    addEventListener('mouseup', e => this.#pressed.delete(e.button === 2 ? 'right' : 'left'), { signal })
    addEventListener('contextmenu', e => e.preventDefault(), { signal })
    addEventListener('blur', () => this.#pressed.clear(), { signal })
    addEventListener('mousemove', e => {
      if (document.pointerLockElement !== canvas) return
      // The ends of the slider are four times slower and faster than the middle.
      const radians = 0.0022 * 4 ** (settings.value['mouse sensitivity'] * 2 - 1)
      this.#yaw -= e.movementX * radians
      this.#pitch = MathUtils.clamp(this.#pitch - e.movementY * radians, -1.55, 1.55)
    }, { signal })
  }

  /** The clicks since this was last asked. */
  takeClicks(): Click[] { return this.#clicks.splice(0) }

  isPressing(button: Click): boolean { return this.#pressed.has(button) }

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
  /** Whole steps taken. It goes up as a foot lands. */
  get steps(): number { return Math.floor(this.#paces) }

  #isHeld(...codes: string[]) { return codes.some(c => this.#keys.has(c)) }

  #axis(minus: readonly string[], plus: readonly string[]) {
    const held = (codes: readonly string[]) => Number(codes.some(c => this.#keys.has(c)))
    return held(plus) - held(minus)
  }

  #look() {
    this.#camera.position.copy(this.feet).add(new Vector3(0, this.#eyes, 0))
    this.#camera.rotation.set(this.#pitch, this.#yaw, 0)
    if (this.#gait.bob === 'gentle') {
      this.#camera.position.y += -Math.cos(this.#paces * Math.PI * 2) * 0.022
      return
    }
    const step = -this.#paces * Math.PI
    const size = this.#bobSize
    this.bob.makeTranslation(Math.sin(step) * size * 0.5, -Math.abs(Math.cos(step) * size), 0)
      .multiply(new Matrix4().makeRotationZ(MathUtils.degToRad(Math.sin(step) * size * 3)))
      .multiply(new Matrix4().makeRotationX(MathUtils.degToRad(Math.abs(Math.cos(step - 0.2) * size) * 5)))
    // The bob moves the world past the camera, so the camera itself moves the other way.
    this.#camera.updateMatrix()
    this.#camera.matrix.multiply(this.bob.clone().invert()).decompose(this.#camera.position, this.#camera.quaternion, this.#camera.scale)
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
    const moved = Math.hypot(this.feet.x - before.x, this.feet.z - before.z)
    this.#walked += moved
    if (this.#body.isGrounded) this.#paces += moved / (this.#gait.bob === 'blocky' ? BLOCKY_BOB.metresPerStep : this.isRunning ? GENTLE_STRIDE.run : GENTLE_STRIDE.walk)
    if (seconds > 0) {
      const wantedBob = this.#body.isGrounded ? Math.min(BLOCKY_BOB.reach, moved / seconds / 20) : 0
      this.#bobSize += (wantedBob - this.#bobSize) * (1 - 0.6 ** (seconds * 20))
    }
    this.#look()
  }

  /** Moves the player without changing their velocity. */
  shift(by: Vector3) {
    this.#body.moveTo(this.feet.clone().add(by))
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
