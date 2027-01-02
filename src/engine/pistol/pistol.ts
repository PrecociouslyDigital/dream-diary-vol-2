import { Euler, Group, MathUtils, PointLight, Quaternion, Vector3, type Object3D } from 'three'
import { match } from 'ts-pattern'
import type { SoundId } from '../../../assets.manifest.ts'
import type { Action } from '../actions.ts'
import type { Solid } from '../physics.ts'
import type { PlayerFor } from '../player.ts'
import { playAt, playSound } from '../sound.ts'
import { IDLE, loaded, operate, slideAt, type Handling, type Pistol, type PistolEvent } from './action.ts'
import { buildBlast } from './blast.ts'
import { fling } from './flung.ts'
import { holdAt, lifted, magazineAt, makeRoom, within, type Pose } from './hold.ts'
import { goesOff } from './mishap.ts'
import { FULL, MAGAZINE_BOXES, MUZZLE, PISTOL_BOXES, PORT } from './measure.ts'
import { loadPistolModel } from './model.ts'

/** Pass these to `sceneWith` for any scene with a pistol in it. */
export const PISTOL_ACTIONS = ['fire', 'aim', 'magazine', 'press check', 'work the slide'] as const satisfies readonly Action[]
type PistolAction = (typeof PISTOL_ACTIONS)[number]
/** List these in the `sounds` of any dream with a pistol in it. */
export const PISTOL_SOUNDS = ['gunshot', 'slideBack', 'slideForward', 'magazineOut', 'magazineIn', 'pistolLands', 'pistolBounces', 'pistolSettles'] as const satisfies readonly SoundId[]

const RANGE = 60
/** Seconds that a dream carries on after the shot that ends it, so the player sees the hit. */
export const AFTER_A_SHOT = 0.25
/** Seconds to bring the sights up. */
const AIMS = 0.2
/** How many spent cases, and how many whole rounds, can lie about before the oldest is picked up. */
const LITTER = 6
/** How many degrees aiming takes off the field of view. */
const AIM_NARROWS = 11
/** With the muzzle raised further than this, in radians, the sights stay down. */
const TOO_HIGH = 0.12
/** How quickly the muzzle goes up near a wall, and comes back down. */
const LIFTS = { up: 30, down: 9 }

/** What a shot does to a pistol that nobody is holding, in newton seconds. */
const RECOIL = 2.6
const WEIGHS = { pistol: 0.9, magazine: 0.28 }
/** Knocks closer together than this, in seconds, make one sound. */
const KNOCKS_APART = 0.045
const between = (low: number, high: number) => low + Math.random() * (high - low)
const anyWay = (most: number) => new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).multiplyScalar(most)

/** How hard turning and walking throw the pistol about. */
const WEIGHT = { turning: 2.6, moving: 0.055 }
/** The most the pistol lags behind a turn, in degrees. */
const MOST_LAG = 11
const UP = new Vector3(0, 1, 0)
/** Keeps a swing under a limit without stopping it dead. */
const soften = (by: number, most: number) => most * Math.tanh(by / most)
/** The slow sway of a hand, between -1 and 1. Give each use its own `apart`, so that they don't move in step. */
const wander = (seconds: number, apart: number) => Math.sin(seconds * 0.83 + apart) * 0.5 + Math.sin(seconds * 1.37 + apart * 2.1) * 0.32 + Math.sin(seconds * 2.9 + apart * 3.7) * 0.18

/** Something that swings back to where it was. */
const spring = (stiffness: number, damping: number) => {
  let [at, speed] = [0, 0]
  return {
    get at() { return at },
    push(by: number) { speed += by },
    settle(seconds: number) {
      // Small steps keep it steady when a frame is slow.
      for (let left = seconds; left > 1e-6; left -= 1 / 240) {
        const step = Math.min(left, 1 / 240)
        speed += (-stiffness * at - damping * speed) * step
        at += speed * step
      }
    },
  }
}

const listen = (player: PlayerFor<PistolAction>): Handling & { isAiming: boolean } => ({
  isFiring: player.take('fire') > 0, isAiming: player.isDoing('aim'),
  isSwapping: player.take('magazine') > 0, isChecking: player.take('press check') > 0, isHolding: player.isDoing('press check'), isRacking: player.take('work the slide') > 0,
})

const sound = (event: PistolEvent) => match(event)
  .with('fired', () => playSound('gunshot', 1.1))
  .with('slide back', () => playSound('slideBack', 0.3))
  .with('slide forward', () => playSound('slideForward', 0.34))
  .with('magazine out', () => playSound('magazineOut', 0.4))
  .with('magazine in', () => playSound('magazineIn', 0.5))
  .with('case out', 'round out', () => undefined)
  .exhaustive()

/** `speed` is how much the knock changed its speed, in metres a second. */
const clatter = (speed: number, at: Vector3) => void playAt(speed > 3.5 ? 'pistolLands' : speed > 1.4 ? 'pistolBounces' : 'pistolSettles', Math.min(1, 0.12 + speed / 7), at)

/**
 * A pistol that floats in front of the player. They can fire it, aim it, work the slide, and take the magazine out and put it back. A press check lasts while its key is held.
 * Add `group` to the scene, call `reset` when the scene begins and `update` every frame. What a shot means is up to the dream.
 */
export const loadPistol = async () => {
  const { body, magazine, spent, live, show } = await loadPistolModel()
  const litter = { cases: Array.from({ length: LITTER }, () => spent.clone()), rounds: Array.from({ length: LITTER }, () => live.clone()) }
  const blast = buildBlast()
  const group = new Group()
  // Stands in for the light that the player's own face and clothes would reflect. It is too weak to reach the walls.
  const fill = new PointLight('#ffe9cf', 0.3, 0, 2)
  group.add(body, magazine, ...litter.cases, ...litter.rounds, blast.group, fill)

  const start = (pistol: Pistol) => ({
    pistol, aim: 0, lift: 0, clock: 0, trigger: 0,
    sway: { yaw: spring(95, 9), pitch: spring(95, 9), side: spring(120, 12), rise: spring(120, 12) }, kick: { up: spring(260, 22), back: spring(420, 30) },
    last: undefined as { yaw: number; pitch: number; feet: Vector3; velocity: Vector3 } | undefined,
    flying: new Map<Object3D, ReturnType<typeof fling>>(),
    thrown: { cases: 0, rounds: 0 },
    /** Where the last shot came from, and the unit vector it went along. */
    shot: undefined as { from: Vector3; way: Vector3 } | undefined,
    /** Set once it is knocked away. */
    dropped: undefined as { push: (by: Vector3, at: Vector3) => void; isGoingOff: boolean; sinceKnock: number } | undefined,
  })
  let now = start(loaded(FULL))
  const put = (thing: Group, { at, turn }: Pose) => {
    thing.position.copy(at)
    thing.quaternion.copy(turn)
  }
  const display = () => show({ slide: slideAt(now.pistol), trigger: now.trigger, rounds: now.pistol.magazine.rounds, isLoaded: now.pistol.isLoaded })

  /** The pistol has weight. It hangs back when the player turns or sets off, and swings past when they stop. */
  const trail = (player: PlayerFor, seconds: number) => {
    const { yaw, pitch } = player.pose
    const { sway, last } = now
    const feet = player.feet.clone()
    const velocity = last && seconds > 0 ? feet.clone().sub(last.feet).divideScalar(seconds).applyAxisAngle(UP, -MathUtils.degToRad(yaw)) : new Vector3()
    if (last && seconds > 0) {
      const turned = MathUtils.euclideanModulo(yaw - last.yaw + 180, 360) - 180
      sway.yaw.push(-turned * WEIGHT.turning)
      sway.pitch.push(-(pitch - last.pitch) * WEIGHT.turning)
      sway.side.push(-(velocity.x - last.velocity.x) * WEIGHT.moving)
      sway.rise.push((velocity.z - last.velocity.z) * WEIGHT.moving * 0.5)
    }
    now.last = { yaw, pitch, feet, velocity }
    for (const swing of [sway.yaw, sway.pitch, sway.side, sway.rise, now.kick.up, now.kick.back]) swing.settle(seconds)
  }

  const floating = (player: PlayerFor): Pose => {
    const { aim, pistol, sway, kick, clock } = now
    const steadiness = 1 - aim * 0.7
    const held = holdAt({ aim, out: pistol.magazine.out, peek: slideAt(pistol).peek })
    const step = player.metresWalked / 1.4 * Math.PI
    const [lag, droop] = [soften(sway.yaw.at, MOST_LAG), soften(sway.pitch.at, MOST_LAG)]
    const drift = new Vector3(
      Math.sin(step) * 0.005 + wander(clock, 0) * 0.0026 - lag * 0.0011 + soften(sway.side.at, 0.03),
      -Math.abs(Math.cos(step)) * 0.0045 + wander(clock, 11) * 0.003 + droop * 0.0009 + soften(sway.rise.at, 0.02),
      kick.back.at,
    ).multiply(new Vector3(steadiness, steadiness, 1))
    const [up, left, roll] = [droop + wander(clock, 23) * 0.55, lag + wander(clock, 37) * 0.6, lag * 0.55 - sway.side.at * 160 + wander(clock, 51) * 0.7]
      .map(degrees => MathUtils.degToRad(degrees * steadiness)) as [number, number, number]
    const swing = new Quaternion().setFromEuler(new Euler(up + MathUtils.degToRad(kick.up.at), left, roll, 'YXZ'))
    return { at: held.at.add(drift), turn: swing.multiply(held.turn) }
  }

  const shoot = (player: PlayerFor, at: Pose) => {
    const [muzzle, way] = [within(at, { at: MUZZLE, turn: new Quaternion() }).at, new Vector3(0, 0, -1).applyQuaternion(at.turn)]
    // Starts at the grip, in case the muzzle is touching something.
    blast.fire(muzzle, way, player.surfaceAlong(at.at, way, RANGE))
    now.shot = { from: at.at.clone(), way }
    now.kick.up.push(330)
    now.kick.back.push(1.5)
  }
  /** Throws a spent case out of the port, or a whole round if it is racked by hand, which is slower. */
  const eject = (kind: keyof typeof litter, at: Pose) => {
    const thing = litter[kind][now.thrown[kind]++ % LITTER]!
    put(thing, within(at, { at: PORT, turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI) }))
    thing.visible = true
    const force = kind === 'cases' ? 1 : 0.6
    now.flying.set(thing, fling(thing, { velocity: new Vector3(2.1, 1.7, 0.5).multiplyScalar(force).applyQuaternion(at.turn), spin: new Vector3(4, 26, 9).multiplyScalar(force), radius: 0.006, bounce: 0.45 }))
  }

  /** `update` for a dropped pistol, which can still fire. */
  const tumble = (seconds: number, player: PlayerFor, dropped: NonNullable<typeof now.dropped>): PistolEvent[] => {
    dropped.sinceKnock += seconds
    const { pistol, events } = operate(now.pistol, seconds, { ...IDLE, isFiring: dropped.isGoingOff })
    dropped.isGoingOff = false
    now.pistol = pistol
    const at: Pose = { at: body.position.clone(), turn: body.quaternion.clone() }
    for (const event of events) {
      void sound(event)
      if (event === 'case out') eject('cases', at)
      if (event !== 'fired') continue
      shoot(player, at)
      const { at: muzzle } = within(at, { at: MUZZLE, turn: new Quaternion() })
      dropped.push(new Vector3(0, 0, RECOIL).applyQuaternion(at.turn), muzzle)
    }
    display()
    return events
  }

  const reset = (pistol = loaded(FULL)) => {
    now = start(pistol)
    for (const thing of [...litter.cases, ...litter.rounds]) thing.visible = false
    group.attach(magazine)
    blast.reset()
    display()
  }
  reset()

  return {
    group,
    /** Where it is. Don't change it. */
    get at(): Vector3 { return body.position },
    /** The line of the last shot since `reset`, for working out what it hit. It stays set after the frame that fired. */
    get shot() { return now.shot },
    /** Puts a pistol back in the player's hands. It is full, loaded and ready unless you pass another. */
    reset,
    /** Takes the player's clicks and key taps, and returns what the pistol did this frame. */
    update(seconds: number, player: PlayerFor<PistolAction>): PistolEvent[] {
      const { eye } = player
      const surfaceAlong = player.surfaceAlong.bind(player)
      now.clock += seconds
      for (const fly of now.flying.values()) fly(seconds, surfaceAlong)
      blast.update(seconds, eye, surfaceAlong)
      if (now.dropped) return tumble(seconds, player, now.dropped)
      const { isAiming, ...handling } = listen(player)

      const { pistol, events } = operate(now.pistol, seconds, seconds > 0 ? handling : IDLE)
      now.pistol = pistol
      now.trigger = events.includes('fired') ? 1 : Math.max(0, now.trigger - seconds / 0.15)
      const isFree = pistol.slide.kind !== 'opening' && pistol.slide.kind !== 'held open' && pistol.magazine.towards === 'grip' && now.lift < TOO_HIGH
      now.aim = MathUtils.clamp(now.aim + (isAiming && isFree ? seconds : -seconds) / AIMS, 0, 1)
      player.narrowedBy = AIM_NARROWS * MathUtils.smoothstep(now.aim, 0, 1)
      trail(player, seconds)

      const head: Pose = { at: eye.position, turn: eye.quaternion }
      const sideways = new Vector3(1, 0, 0).applyQuaternion(eye.quaternion)
      const wanted = within(head, floating(player))
      const { at, lift } = makeRoom(wanted, eye.position, sideways, player.clearance.bind(player))
      now.lift = seconds === 0 ? lift : now.lift + (lift - now.lift) * (1 - Math.exp(-(lift > now.lift ? LIFTS.up : LIFTS.down) * seconds))
      const held = lifted({ at, turn: wanted.turn }, sideways, now.lift)

      for (const event of events) {
        void sound(event)
        if (event === 'fired') shoot(player, held)
        if (event === 'case out') eject('cases', held)
        if (event === 'round out') eject('rounds', held)
      }
      put(body, held)
      fill.position.copy(eye.position).addScaledVector(sideways, -0.12)
      const toHead = eye.quaternion.clone().invert()
      const fromEye: Pose = { at: held.at.clone().sub(eye.position).applyQuaternion(toHead), turn: toHead.clone().multiply(held.turn) }
      put(magazine, within(head, magazineAt(fromEye, pistol.magazine.out)))
      display()
      return events
    },
    /** Knocks the pistol out of the player's hands, until `reset`. `way` is the level direction of the blow. It lands differently each time, and now and then it goes off. */
    drop(way: Vector3, player: PlayerFor) {
      const isSeated = now.pistol.magazine.out === 0
      if (isSeated) body.attach(magazine)
      else now.pistol = { ...now.pistol, magazine: { ...now.pistol.magazine, out: 1, towards: 'eye' } }
      const walking = (now.last?.velocity ?? new Vector3()).clone().applyAxisAngle(UP, MathUtils.degToRad(now.last?.yaw ?? 0))
      const toss = (prop: Object3D, boxes: readonly Solid[], kilograms: number, onKnock: (change: Vector3) => void) => player.toss({
        prop, boxes, kilograms, onKnock, spin: anyWay(13),
        velocity: walking.clone().multiplyScalar(0.15).addScaledVector(way, between(3.6, 4.8)).add(anyWay(0.5)).add(new Vector3(0, between(0.6, 2), 0)),
      })
      const dropped = now.dropped = {
        isGoingOff: false as boolean, sinceKnock: Infinity,
        push: toss(body, PISTOL_BOXES, WEIGHS.pistol, change => {
          const ahead = new Vector3(0, 0, -1).applyQuaternion(body.quaternion)
          if (goesOff(change, ahead, Math.random())) dropped.isGoingOff = true
          if (dropped.sinceKnock < KNOCKS_APART) return
          dropped.sinceKnock = 0
          clatter(change.length(), body.position)
        }),
      }
      if (!isSeated) toss(magazine, MAGAZINE_BOXES, WEIGHS.magazine, change => { if (change.length() > 1) clatter(change.length() * 0.5, magazine.position) })
    },
  }
}
export type HeldPistol = Awaited<ReturnType<typeof loadPistol>>
