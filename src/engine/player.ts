import { MathUtils, Matrix4, Vector3, type PerspectiveCamera, type Quaternion } from 'three'
import type { Shot } from './dream.ts'
import { settings } from './settings.ts'
import { Body, type Gate, type Leap, type Loose, type Mound, type Solid, type Surface } from './physics.ts'

const EYES = 1.62
/** Metres per step. */
const GENTLE_STRIDE = { walk: 1.4, run: 2 }
const BLOCKY_BOB = { reach: 0.1, metresPerStep: 1 / 0.6 }
const DOUBLE_TAP = 300
/** How far a page scrolls for one notch of the wheel, in pixels. Trackpads send many smaller amounts. */
const NOTCH = 60

/** How someone moves, in metres and seconds. */
export type Gait = {
  walk: number
  run: number
  /** Running is held on shift, or started by tapping forwards twice. */
  runBy: 'shift' | 'double tap'
  /** Creeping is held on shift. */
  creep?: { speed: number; eyes: number }
  leap?: Leap
  /** For someone who can't get up. `turns` is how far they can look to each side, in degrees. */
  seat?: { eyes: number; turns: number }
  bob: 'gentle' | 'blocky'
}
export const STROLL: Gait = { walk: 2.6, run: 5, runBy: 'shift', bob: 'gentle' }

/** Someone sitting down, who can only look around. */
export const sitting = (seat: NonNullable<Gait['seat']>): Gait => ({ walk: 0, run: 0, runBy: 'shift', bob: 'gentle', seat })

export type Click = 'left' | 'right'

/** How far down the player looks, in degrees. Something lying at 15 degrees to the ground then faces them. */
const DOWN = -75
const SECONDS_TO_LOOK = { down: 0.7, up: 1.5 }
/** Someone still looking down as they come into a dream, with the field of view they had in the last one. */
export type Waking = { fov: number }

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
  #fov: number
  readonly #glanceFov: number
  readonly #clicks: Click[] = []
  readonly #pressed = new Set<Click>()
  readonly #taps: string[] = []
  readonly #slid = { x: 0, y: 0 }
  /** Whether the player is looking down at something in front of them. The mouse then stops turning their head. */
  isLookingDown = false
  /** How many degrees to take off the field of view. */
  narrowedBy = 0
  #glance = 0
  #turned = 0
  readonly bob = new Matrix4()
  #bobSize = 0
  #body: Body
  #eyes: number
  #isRunning = false
  #isSwept = false
  #stretch = 1
  #lastTap = 0
  #yaw: number
  #pitch: number
  #walked = 0
  /** Steps taken, including a fraction of the current one. */
  #paces = 0

  constructor(camera: PerspectiveCamera, canvas: HTMLElement, place: { solids: readonly (Solid | Mound)[]; gates?: readonly Gate[]; loose?: readonly Loose[]; gait?: Gait }, shot: Shot, keys: ReadonlySet<string>, waking?: Waking) {
    this.#camera = camera
    this.#keys = keys
    this.#gait = place.gait ?? STROLL
    this.#eyes = this.#gait.seat?.eyes ?? EYES
    this.#fov = shot.fov
    this.#body = new Body(place.solids, shot.feet, place.gates, place.loose)
    this.#yaw = MathUtils.degToRad(shot.yaw)
    this.#pitch = MathUtils.degToRad(shot.pitch)
    this.#glance = waking ? 1 : 0
    this.#glanceFov = waking?.fov ?? shot.fov
    camera.fov = this.#glanceFov
    camera.rotation.order = 'YXZ'
    camera.updateProjectionMatrix()
    this.#look()

    const { signal } = this.#listeners
    addEventListener('keydown', e => {
      if (document.pointerLockElement === canvas) {
        // Tab would otherwise move to the browser's own buttons, and Alt would open its menus.
        if (e.code === 'Tab' || e.altKey) e.preventDefault()
        if (!e.repeat) this.tap(e.altKey ? `Alt+${e.code}` : e.code)
      }
      if (e.code === 'KeyW' && !e.repeat) {
        if (e.timeStamp - this.#lastTap < DOUBLE_TAP) this.#isRunning = true
        this.#lastTap = e.timeStamp
      }
    }, { signal })
    addEventListener('keyup', e => { if (e.key === 'Alt' && document.pointerLockElement === canvas) e.preventDefault() }, { signal })
    addEventListener('mousedown', e => {
      if (document.pointerLockElement !== canvas) return
      const click = e.button === 2 ? 'right' : 'left'
      this.#clicks.push(click)
      this.#pressed.add(click)
    }, { signal })
    addEventListener('wheel', e => { if (document.pointerLockElement === canvas) this.#turned += e.deltaY }, { signal })
    addEventListener('mouseup', e => this.#pressed.delete(e.button === 2 ? 'right' : 'left'), { signal })
    addEventListener('contextmenu', e => e.preventDefault(), { signal })
    addEventListener('blur', () => this.#pressed.clear(), { signal })
    addEventListener('mousemove', e => {
      if (document.pointerLockElement !== canvas) return
      if (this.isLookingDown) {
        this.#slid.x += e.movementX
        this.#slid.y += e.movementY
        return
      }
      // The ends of the slider are four times slower and faster than the middle.
      const radians = 0.0022 * 4 ** (settings.value['mouse sensitivity'] * 2 - 1)
      const turned = this.#yaw - e.movementX * radians
      const ahead = MathUtils.degToRad(shot.yaw)
      const reach = MathUtils.degToRad(this.#gait.seat?.turns ?? Infinity)
      this.#yaw = MathUtils.clamp(turned, ahead - reach, ahead + reach)
      this.#pitch = MathUtils.clamp(this.#pitch - e.movementY * radians, -1.55, 1.55)
    }, { signal })
  }

  /** The clicks since this was last asked. */
  takeClicks(): Click[] { return this.#clicks.splice(0) }

  /** How far the mouse has moved while the player looked down, in pixels, since this was last asked. */
  takeSlide(): { x: number; y: number } {
    const slid = { ...this.#slid }
    Object.assign(this.#slid, { x: 0, y: 0 })
    return slid
  }

  /** Presses a key, as if on the keyboard. A key pressed along with Alt is written like `Alt+KeyR`. */
  tap(key: string) { this.#taps.push(key) }
  /** The keys pressed since this was last asked. */
  takeTaps(): string[] { return this.#taps.splice(0) }
  /** How many notches the mouse wheel has turned since this was last asked, towards the player if positive. */
  takeNotches(): number {
    const notches = Math.trunc(this.#turned / NOTCH)
    this.#turned -= notches * NOTCH
    return notches
  }

  /** Whether a key, such as `KeyR`, is down now. */
  isHolding(key: string): boolean { return this.#isHeld(key) }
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
  /** How far the player has bent their head, from 0 to 1. */
  get glance(): number { return MathUtils.smootherstep(this.#glance, 0, 1) }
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
    this.#camera.rotation.set(MathUtils.lerp(this.#pitch, MathUtils.degToRad(DOWN), this.glance), this.#yaw, 0)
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
    if (this.#isSwept) return
    if (!this.#isHeld('KeyW')) this.#isRunning = false
    const { walk, run, creep, leap, seat } = this.#gait
    const pace = this.isCreeping && creep ? creep.speed : this.isRunning ? run : walk
    const ease = 1 - Math.exp(-14 * seconds)
    this.#eyes += ((this.isCreeping && creep ? creep.eyes : seat?.eyes ?? EYES) - this.#eyes) * ease
    const isStretched = this.#gait.runBy === 'double tap' && this.isRunning
    this.#glance = MathUtils.clamp(this.#glance + (this.isLookingDown ? seconds / SECONDS_TO_LOOK.down : -seconds / SECONDS_TO_LOOK.up), 0, 1)
    this.#stretch += ((isStretched ? 1.12 : 1) - this.#stretch) * ease
    this.#camera.fov = MathUtils.lerp(this.#fov * this.#stretch - this.narrowedBy, this.#glanceFov, this.glance)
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

  /** Takes the camera away from the player, for the rest of the scene. Call it every frame to move their eyes. */
  sweep(eye: Vector3, turn: Quaternion) {
    this.#isSwept = true
    this.#camera.position.copy(eye)
    this.#camera.quaternion.copy(turn)
  }

  /** How many metres a ball can go from one spot straight towards another before it touches something solid. */
  clearance(from: Vector3, to: Vector3, radius: number): number { return this.#body.clearance(from, to, radius) }
  /** The first solid surface along a line, and which way it faces. `way` is a unit vector. Loose things do not count. */
  surfaceAlong(from: Vector3, way: Vector3, metres: number): Surface | undefined { return this.#body.surfaceAlong(from, way, metres) }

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
