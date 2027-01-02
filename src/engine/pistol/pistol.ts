import { Group, MathUtils, PointLight, Quaternion, Vector3 } from 'three'
import { match } from 'ts-pattern'
import type { SoundId } from '../../../assets.manifest.ts'
import type { Player } from '../player.ts'
import { playSound } from '../sound.ts'
import { IDLE, loaded, operate, slideAt, type Handling, type PistolEvent } from './action.ts'
import { buildBlast } from './blast.ts'
import { fling } from './flung.ts'
import { holdAt, lifted, magazineAt, makeRoom, within, type Pose } from './hold.ts'
import { FULL, MUZZLE, PORT } from './measure.ts'
import { loadPistolModel } from './model.ts'

/** List these in the `sounds` of any dream with a pistol in it. */
export const PISTOL_SOUNDS = ['gunshot', 'slideBack', 'slideForward', 'magazineOut', 'magazineIn'] as const satisfies readonly SoundId[]

const RANGE = 60
/** Seconds to bring the sights up. */
const AIMS = 0.2
/** How many degrees aiming takes off the field of view. */
const AIM_NARROWS = 11
/** With the muzzle raised further than this, in radians, the sights stay down. */
const TOO_HIGH = 0.12
/** How quickly the muzzle goes up near a wall, and comes back down. */
const LIFTS = { up: 30, down: 9 }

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

const listen = (player: Player): Handling & { isAiming: boolean } => {
  const taps = player.takeTaps()
  return {
    isFiring: player.takeClicks().includes('left'), isAiming: player.isPressing('right'),
    isSwapping: taps.includes('KeyR'), isChecking: taps.includes('Alt+KeyR'), isHolding: player.isHolding('KeyR'),
  }
}

const sound = (event: PistolEvent) => match(event)
  .with('fired', () => playSound('gunshot', 1.1))
  .with('slide back', () => playSound('slideBack', 0.3))
  .with('slide forward', () => playSound('slideForward', 0.34))
  .with('magazine out', () => playSound('magazineOut', 0.4))
  .with('magazine in', () => playSound('magazineIn', 0.5))
  .with('case out', () => undefined)
  .exhaustive()

/**
 * A pistol that floats in front of the player. Left click fires and right click aims. R takes the magazine out and puts it back. Alt+R is a press check, which lasts while R is held.
 * Add `group` to the scene, call `reset` when the scene begins and `update` every frame. What a shot means is up to the dream.
 */
export const loadPistol = async () => {
  const { body, magazine, spent, show } = await loadPistolModel()
  const blast = buildBlast()
  const group = new Group()
  // Stands in for the light that the player's own face and clothes would reflect. It is too weak to reach the walls.
  const fill = new PointLight('#ffe9cf', 0.3, 0, 2)
  group.add(body, magazine, spent, blast.group, fill)

  const start = () => ({
    pistol: loaded(FULL), aim: 0, lift: 0, clock: 0, trigger: 0,
    sway: { yaw: spring(150, 17), pitch: spring(150, 17) }, kick: { up: spring(260, 22), back: spring(420, 30) },
    facing: undefined as { yaw: number; pitch: number } | undefined,
    flying: [] as ReturnType<typeof fling>[], isDropped: false,
  })
  let now = start()
  const put = (thing: Group, { at, turn }: Pose) => {
    thing.position.copy(at)
    thing.quaternion.copy(turn)
  }
  const display = () => show({ slide: slideAt(now.pistol), trigger: now.trigger, rounds: now.pistol.magazine.rounds, isLoaded: now.pistol.isLoaded })

  /** The pistol trails a little behind when the player turns. */
  const trail = (player: Player, seconds: number) => {
    const { yaw, pitch } = player.pose
    const { sway, facing } = now
    if (facing && seconds > 0) {
      const turned = MathUtils.euclideanModulo(yaw - facing.yaw + 180, 360) - 180
      sway.yaw.push(MathUtils.clamp(-turned * 2.2, -60, 60))
      sway.pitch.push(MathUtils.clamp(-(pitch - facing.pitch) * 2.2, -60, 60))
    }
    now.facing = { yaw, pitch }
    for (const swing of [sway.yaw, sway.pitch, now.kick.up, now.kick.back]) swing.settle(seconds)
  }

  const floating = (player: Player): Pose => {
    const { aim, pistol, sway, kick, clock } = now
    const steadiness = 1 - aim * 0.75
    const held = holdAt({ aim, out: pistol.magazine.out, peek: slideAt(pistol).peek })
    const step = player.metresWalked / 1.4 * Math.PI
    const drift = new Vector3(Math.sin(step) * 0.0045 + Math.sin(clock * 0.9) * 0.0012, -Math.abs(Math.cos(step)) * 0.004 + Math.sin(clock * 1.7) * 0.0016, kick.back.at).multiply(new Vector3(steadiness, steadiness, 1))
    const swing = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), MathUtils.degToRad(sway.yaw.at * steadiness))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(sway.pitch.at * steadiness + kick.up.at)))
    return { at: held.at.add(drift), turn: swing.multiply(held.turn) }
  }

  const shoot = (player: Player, at: Pose) => {
    const [muzzle, way] = [within(at, { at: MUZZLE, turn: new Quaternion() }).at, new Vector3(0, 0, -1).applyQuaternion(at.turn)]
    // Starts at the grip, in case the muzzle is touching something.
    blast.fire(muzzle, way, player.surfaceAlong(at.at, way, RANGE))
    now.kick.up.push(330)
    now.kick.back.push(1.5)
  }
  const ejectCase = (at: Pose) => {
    put(spent, within(at, { at: PORT, turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI) }))
    spent.visible = true
    now.flying.push(fling(spent, { velocity: new Vector3(2.1, 1.7, 0.5).applyQuaternion(at.turn), spin: new Vector3(4, 26, 9), radius: 0.006, bounce: 0.45 }))
  }

  const reset = () => {
    now = start()
    spent.visible = false
    group.attach(magazine)
    blast.reset()
    display()
  }
  reset()

  return {
    group,
    /** Puts a full, loaded pistol back in the player's hands. */
    reset,
    /** Takes the player's clicks and key taps, and returns what the pistol did this frame. */
    update(seconds: number, player: Player): PistolEvent[] {
      const { eye } = player
      const surfaceAlong = player.surfaceAlong.bind(player)
      now.clock += seconds
      for (const fly of now.flying) fly(seconds, surfaceAlong)
      blast.update(seconds, eye, surfaceAlong)
      const { isAiming, ...handling } = listen(player)
      if (now.isDropped) return []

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
        if (event === 'case out') ejectCase(held)
      }
      put(body, held)
      fill.position.copy(eye.position).addScaledVector(sideways, -0.12)
      const toHead = eye.quaternion.clone().invert()
      const fromEye: Pose = { at: held.at.clone().sub(eye.position).applyQuaternion(toHead), turn: toHead.clone().multiply(held.turn) }
      put(magazine, within(head, magazineAt(fromEye, pistol.magazine.out)))
      display()
      return events
    },
    /** Knocks the pistol out of the player's hands, until `reset`. `way` is the level direction it flies in. */
    drop(way: Vector3) {
      now.isDropped = true
      const isSeated = now.pistol.magazine.out === 0
      if (isSeated) body.attach(magazine)
      for (const thing of isSeated ? [body] : [body, magazine]) {
        now.flying.push(fling(thing, { velocity: way.clone().multiplyScalar(2.4).setY(1.6), spin: new Vector3(way.z * 7, 5, -way.x * 7), radius: 0.03, bounce: 0.3 }))
      }
    },
  }
}
export type HeldPistol = Awaited<ReturnType<typeof loadPistol>>
