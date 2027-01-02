import { MathUtils, Matrix4, Vector3, type PerspectiveCamera, type Quaternion } from 'three'
import type { Shot } from './dream.ts'
import { walkingActions, type Action } from './actions.ts'
import { keys, type Controls } from './controls.ts'
import { settings } from './settings.ts'
import { Body, type Gate, type Leap, type Loose, type Mound, type Solid, type Surface, type Tossed } from './physics.ts'

const EYES = 1.62
/** Metres per step. */
const GENTLE_STRIDE = { walk: 1.4, run: 2 }
const BLOCKY_BOB = { reach: 0.1, metresPerStep: 1 / 0.6 }
/** The longest gap between two taps forwards that starts a run, in seconds. */
const DOUBLE_TAP = 0.3
/** How far a page scrolls for one notch of the wheel, in pixels. Trackpads send many smaller amounts. */
const NOTCH = 60

/** How someone moves, in metres and seconds. */
export type Gait = {
  walk: number
  run: number
  /** `holding` runs while the run key is held. `double tap` runs after two taps forwards, or while the sprint key is held. */
  runBy: 'holding' | 'double tap'
  creep?: { speed: number; eyes: number }
  leap?: Leap
  /** For someone who can't get up. `turns` is how far they can look to each side, in degrees. */
  seat?: { eyes: number; turns: number }
  /** How far the eyes go to one side, in metres, and how far the head tilts, in degrees. */
  lean?: { reach: number; tilt: number }
  bob: 'gentle' | 'blocky'
}
/** Someone in a scene where they can do `A`, as well as walk. A scene can't ask whether they are doing anything else. */
export type PlayerFor<A extends Action = never> = Omit<Player, 'take' | 'isDoing'> & { readonly take: (action: A) => number; readonly isDoing: (action: A) => boolean }

export const STROLL: Gait = { walk: 2.6, run: 5, runBy: 'holding', bob: 'gentle' }

/** Someone sitting down, who can only look around. */
export const sitting = (seat: NonNullable<Gait['seat']>): Gait => ({ walk: 0, run: 0, runBy: 'holding', bob: 'gentle', seat })

/** Metres between the eyes and a wall when leaning. Any less, and the corner of the view would go through it. */
const NOSE = 0.17
const LEAN_DIPS = 0.14

/** How far down the player looks, in degrees. Something lying at 15 degrees to the ground then faces them. */
const DOWN = -75
const SECONDS_TO_LOOK = { down: 0.7, up: 1.5 }
/** Where someone's eyes go when they lean in to look down at something. Angles are in degrees. */
export type Lean = { eye: Vector3; pitch: number; fov: number; seconds: number }
/** Someone still looking down as they come into a dream, with the field of view they had in the last one. */
export type Waking = { fov: number }

/** First-person movement and camera. */
export class Player {
  readonly #camera: PerspectiveCamera
  readonly #controls: Controls
  readonly #listeners = new AbortController()
  readonly #velocity = new Vector3()
  readonly #gait: Gait
  readonly #walking: ReadonlySet<Action>
  #fov: number
  readonly #glanceFov: number
  readonly #slid = { x: 0, y: 0 }
  /** Whether the player is looking down at something in front of them. The mouse then stops turning their head. */
  isLookingDown = false
  /** Set this for a player who leans over what they look down at. Otherwise they only bend their head. */
  lean: Lean | undefined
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
  /** Seconds since the player last started forwards. */
  #sinceTap = Infinity
  /** From -1 on the left to 1 on the right. */
  #lean = 0
  #yaw: number
  /** The way the player faced when they arrived. */
  readonly #ahead: number
  #pitch: number
  #walked = 0
  /** Steps taken, including a fraction of the current one. */
  #paces = 0

  constructor(camera: PerspectiveCamera, canvas: HTMLElement, place: { solids: readonly (Solid | Mound)[]; gates?: readonly Gate[]; loose?: readonly Loose[] }, gait: Gait, shot: Shot, controls: Controls, waking?: Waking) {
    this.#camera = camera
    this.#controls = controls
    controls.forget()
    this.#gait = gait
    this.#walking = new Set(walkingActions(gait))
    this.#eyes = this.#gait.seat?.eyes ?? EYES
    this.#fov = shot.fov
    this.#body = new Body(place.solids, shot.feet, place.gates, place.loose)
    this.#yaw = this.#ahead = MathUtils.degToRad(shot.yaw)
    this.#pitch = MathUtils.degToRad(shot.pitch)
    this.#glance = waking ? 1 : 0
    this.#glanceFov = waking?.fov ?? shot.fov
    camera.fov = this.#glanceFov
    camera.rotation.order = 'YXZ'
    camera.updateProjectionMatrix()
    this.#look()

    const { signal } = this.#listeners
    addEventListener('wheel', e => { if (document.pointerLockElement === canvas) this.#turned += e.deltaY }, { signal })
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
      const reach = MathUtils.degToRad(this.#gait.seat?.turns ?? Infinity)
      this.#yaw = MathUtils.clamp(turned, this.#ahead - reach, this.#ahead + reach)
      this.#pitch = MathUtils.clamp(this.#pitch - e.movementY * radians, -1.55, 1.55)
    }, { signal })
  }

  /** How far the mouse has moved while the player looked down, in pixels, since this was last asked. */
  takeSlide(): { x: number; y: number } {
    const slid = { ...this.#slid }
    Object.assign(this.#slid, { x: 0, y: 0 })
    return slid
  }

  /** How many times the player has started to do something since this was last asked. Only ask about what the scene uses, because the menu lists an action's keys once the player has done it. */
  take(action: Action): number { return this.#controls.take(action) }
  isDoing(action: Action): boolean { return this.#controls.isDoing(action) }
  /** How many notches the mouse wheel has turned since this was last asked, towards the player if positive. */
  takeNotches(): number {
    const notches = Math.trunc(this.#turned / NOTCH)
    this.#turned -= notches * NOTCH
    return notches
  }

  get isCreeping(): boolean { return this.#isMoving('sneak') }
  get isRunning(): boolean {
    if (this.isCreeping) return false
    if (this.#isMoving('run')) return true
    // Ctrl+W closes the tab, unless the game is full screen and the browser lets it keep the shortcut.
    const isSafe = document.fullscreenElement !== null || !keys.value.sprint.includes('Control')
    return this.#isRunning || (isSafe && this.#isMoving('sprint'))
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

  /** Ignores what this gait can't do, so that the menu doesn't list it. */
  #isMoving(action: Action) { return this.#walking.has(action) && this.isDoing(action) }
  #axis(minus: Action, plus: Action) { return Number(this.#isMoving(plus)) - Number(this.#isMoving(minus)) }

  /** Moves the eyes to one side, as far as the walls allow. */
  #leanOver({ reach, tilt }: NonNullable<Gait['lean']>) {
    const upright = this.#camera.position.clone()
    const aside = new Vector3(Math.cos(this.#yaw), 0, -Math.sin(this.#yaw)).multiplyScalar(reach * Math.sign(this.#lean))
    const room = this.#lean === 0 ? 0 : this.clearance(upright, upright.clone().add(aside), NOSE) / reach
    // Cut short at once, so that walking along a wall can't push the eyes into it.
    this.#lean = MathUtils.clamp(this.#lean, -room, room)
    const share = Math.abs(this.#lean)
    this.#camera.position.addScaledVector(aside, share)
    this.#camera.position.y -= LEAN_DIPS * reach * share ** 2
    this.#camera.rotation.z = -MathUtils.degToRad(tilt) * this.#lean
  }

  #look() {
    this.#camera.position.copy(this.feet).add(new Vector3(0, this.#eyes, 0))
    this.#camera.rotation.set(MathUtils.lerp(this.#pitch, MathUtils.degToRad(this.lean?.pitch ?? DOWN), this.glance), this.lean ? MathUtils.lerp(this.#yaw, this.#ahead, this.glance) : this.#yaw, 0)
    if (this.lean) this.#camera.position.lerp(this.lean.eye, this.glance)
    if (this.#gait.bob === 'gentle') {
      this.#camera.position.y += -Math.cos(this.#paces * Math.PI * 2) * 0.022
      if (this.#gait.lean) this.#leanOver(this.#gait.lean)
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
    if (this.#isSwept) return this.#body.rest(seconds)
    const { walk, run, creep, leap, seat } = this.#gait
    this.#sinceTap += seconds
    if (this.#gait.runBy === 'double tap') {
      if (!this.isDoing('forwards')) this.#isRunning = false
      const taps = this.take('forwards')
      if (taps > 1 || (taps === 1 && this.#sinceTap < DOUBLE_TAP)) this.#isRunning = true
      if (taps > 0) this.#sinceTap = 0
    }
    const pace = this.isCreeping && creep ? creep.speed : this.isRunning ? run : walk
    const ease = 1 - Math.exp(-14 * seconds)
    this.#eyes += ((this.isCreeping && creep ? creep.eyes : seat?.eyes ?? EYES) - this.#eyes) * ease
    this.#lean += (this.#axis('lean left', 'lean right') - this.#lean) * (1 - Math.exp(-11 * seconds))
    const isStretched = this.#gait.runBy === 'double tap' && this.isRunning
    this.#glance = MathUtils.clamp(this.#glance + (this.isLookingDown ? seconds / (this.lean?.seconds ?? SECONDS_TO_LOOK.down) : -seconds / (this.lean?.seconds ?? SECONDS_TO_LOOK.up)), 0, 1)
    this.#stretch += ((isStretched ? 1.12 : 1) - this.#stretch) * ease
    this.#camera.fov = MathUtils.lerp(this.#fov * this.#stretch - this.narrowedBy, this.lean?.fov ?? this.#glanceFov, this.glance)
    this.#camera.updateProjectionMatrix()
    const wanted = new Vector3(this.#axis('left', 'right'), 0, this.#axis('forwards', 'backwards'))
      .clampLength(0, 1)
      .multiplyScalar(pace)
      .applyAxisAngle(new Vector3(0, 1, 0), this.#yaw)
    this.#velocity.lerp(wanted, 1 - Math.exp(-10 * seconds))
    const before = this.feet.clone()
    this.#body.walk(this.#velocity, seconds, this.#isMoving('jump') ? leap : undefined)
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

  /** Lets go of something in the scene. Returns a way to push it, with an impulse in newton seconds at a point. */
  toss(thing: Tossed) { return this.#body.toss(thing) }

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
