import { AnimationMixer, Group, MathUtils, Quaternion, Vector3, type Object3D } from 'three'
import { match } from 'ts-pattern'
import { actor } from '../../engine/assets.ts'
import type { Player } from '../../engine/player.ts'

type Doing =
  | { kind: 'minding the shop' }
  | { kind: 'standing behind you'; for: number }
  | { kind: 'coming round' }
  | { kind: 'turning the pan' }

const NEAR_PAN = 1.45
const PACE = 0.9
const PAUSE = 0.7
const SECONDS_TO_REACH = 1.2
/** She is four feet tall at the counter. By the time she reaches the pan she is six foot two. */
const GROWN = 1.88 / 1.22
/** She stands this far behind the player, and this far to their left. */
const SHOULDER = { behind: 0.34, left: 0.42 }

const flat = (v: Vector3) => v.clone().setY(0)
const placeOf = (o: Object3D) => o.getWorldPosition(new Vector3())

/** Turns a bone so that the next bone along lies in the direction of the target. */
const aim = (bone: Object3D, next: Object3D, target: Vector3, amount: number) => {
  bone.updateWorldMatrix(true, true)
  const from = placeOf(bone)
  const swing = new Quaternion().setFromUnitVectors(placeOf(next).sub(from).normalize(), target.clone().sub(from).normalize())
  const wanted = swing.multiply(bone.getWorldQuaternion(new Quaternion()))
  const local = bone.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(wanted)
  bone.quaternion.slerp(local, amount)
}

export const clerk = async (spots: { counter: Vector3; beside: Vector3; pan: Vector3; grip: () => Vector3 }) => {
  const { body, clips } = await actor('woman')
  body.traverse(part => { part.frustumCulled = false })
  const woman = new Group()
  woman.add(body)
  woman.position.copy(spots.counter)

  const walk = clips[0]!.clone()
  walk.tracks = walk.tracks.filter(t => !/Hips.*\.position$/.test(t.name))
  const mixer = new AnimationMixer(body)
  mixer.clipAction(walk).play()
  mixer.update(0)

  const bone = (name: RegExp): Object3D => {
    let found: Object3D | undefined
    body.traverse(b => { if (name.test(b.name)) found ??= b })
    if (!found) throw new Error(`The woman has no ${name}`)
    return found
  }
  const arms = (['Left', 'Right'] as const).map(side => ({
    upper: bone(new RegExp(`${side}Arm`)), lower: bone(new RegExp(`${side}ForeArm`)), hand: bone(new RegExp(`${side}Hand(?!Thumb|Index|Middle|Ring|Pinky)`)), knuckle: bone(new RegExp(`${side}HandMiddle1`)),
  }))
  /** Puts a hand on the target, with the elbow bent downwards if it is close. */
  const reach = ({ upper, lower, hand }: (typeof arms)[number], target: Vector3, amount: number) => {
    const [shoulder, elbow, wrist] = [placeOf(upper), placeOf(lower), placeOf(hand)]
    const [a, b] = [shoulder.distanceTo(elbow), elbow.distanceTo(wrist)]
    const way = target.clone().sub(shoulder)
    const distance = Math.min(way.length(), (a + b) * 0.999)
    way.normalize()
    const along = (a * a - b * b + distance * distance) / (2 * distance)
    const down = new Vector3(0, -1, 0).addScaledVector(way, way.y).normalize()
    const bend = shoulder.clone().addScaledVector(way, along).addScaledVector(down, Math.sqrt(Math.max(0, a * a - along * along)))
    aim(upper, lower, bend, amount)
    aim(lower, hand, target, amount)
  }
  const face = (target: Vector3) => { woman.rotation.y = Math.atan2(target.x - woman.position.x, target.z - woman.position.z) }
  const stand = () => {
    mixer.setTime(0)
    for (const arm of arms) reach(arm, placeOf(arm.upper).add(new Vector3(0.001, -9, 0)), 0.9)
  }

  /** Swings a hand up from her side and over to the handle. */
  const reachOver = (arm: (typeof arms)[number], amount: number) => {
    const from = placeOf(arm.hand)
    const grip = spots.grip()
    const hold = grip.clone().addScaledVector(grip.clone().sub(spots.pan).normalize(), 0.05)
    const above = from.clone().lerp(hold, 0.55).add(new Vector3(0, 0.12, 0.3))
    const [first, second] = [from.clone().lerp(above, amount), above.clone().lerp(hold, amount)]
    reach(arm, first.lerp(second, amount), 1)
    aim(arm.hand, arm.knuckle, spots.pan, amount)
  }

  let doing: Doing = { kind: 'minding the shop' }
  let [tilt, size, reached] = [0, 1, 0]
  return {
    body: woman,
    /** How far she has turned the pan, from 0 to 1. */
    update(seconds: number, player: Player): number {
      const ahead = flat(player.looking).normalize()
      const toPan = flat(spots.pan.clone().sub(player.feet))
      const isLooking = toPan.length() < NEAR_PAN && toPan.normalize().dot(ahead) > 0.6
      const isSeen = flat(woman.position.clone().sub(player.feet)).normalize().dot(ahead) > 0.3
      const goHome = (): Doing => {
        woman.position.copy(spots.counter)
        size = 1
        tilt = 0
        woman.scale.setScalar(size)
        return { kind: 'minding the shop' }
      }

      doing = match(doing)
        .returnType<Doing>()
        .with({ kind: 'minding the shop' }, now => {
          stand()
          face(player.feet)
          if (!isLooking) return now
          const left = new Vector3(ahead.z, 0, -ahead.x)
          woman.position.copy(flat(player.feet)).addScaledVector(ahead, -SHOULDER.behind).addScaledVector(left, SHOULDER.left)
          return { kind: 'standing behind you', for: 0 }
        })
        .with({ kind: 'standing behind you' }, now => {
          stand()
          face(player.feet)
          if (now.for > PAUSE) return { kind: 'coming round' }
          return { kind: 'standing behind you', for: now.for + seconds }
        })
        .with({ kind: 'coming round' }, now => {
          const way = flat(spots.beside.clone().sub(woman.position))
          if (way.length() < 0.05) return { kind: 'turning the pan' }
          face(spots.beside)
          size += (GROWN - size) * (1 - Math.exp(-2.4 * seconds))
          woman.scale.setScalar(size)
          woman.position.addScaledVector(way.clone().normalize(), Math.min(way.length(), PACE * seconds))
          mixer.update(seconds)
          return now
        })
        .with({ kind: 'turning the pan' }, now => {
          size += (GROWN - size) * (1 - Math.exp(-2.4 * seconds))
          woman.scale.setScalar(size)
          stand()
          face(player.feet)
          // She takes hold before she turns it, and turns it back before she lets go.
          const isHolding = reached === 1
          if (isHolding) tilt += ((isLooking ? 1 : 0) - tilt) * (1 - Math.exp(-1.3 * seconds))
          if (isLooking || tilt < 0.02) reached = MathUtils.clamp(reached + (isLooking ? seconds : -seconds) / SECONDS_TO_REACH, 0, 1)
          reachOver(arms[0]!, MathUtils.smootherstep(reached, 0, 1))
          return isLooking || reached > 0 || isSeen ? now : goHome()
        })
        .exhaustive()
      return doing.kind === 'turning the pan' ? tilt : 0
    },
  }
}
