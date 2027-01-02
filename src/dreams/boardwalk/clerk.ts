import { AnimationMixer, BoxGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, Quaternion, Raycaster, SkinnedMesh, Vector3, type Object3D } from 'three'
import { match } from 'ts-pattern'
import { actor } from '../../engine/assets.ts'
import { rest } from '../../engine/pace.ts'
import type { PlayerFor } from '../../engine/player.ts'
import { isBehindShelves } from './shop-plan.ts'

type Doing =
  | { kind: 'nowhere to be seen' }
  | { kind: 'standing behind you'; for: number }
  | { kind: 'coming round' }
  | { kind: 'holding up the pan' }

const NEAR_PAN = 1.45
const PACE = 0.9
const PAUSE = 0.7
const SECONDS_TO_REACH = 1.2
/** She grows from four feet tall at the counter to six feet at the pan. */
const GROWN = 1.82 / 1.22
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

type Sole = { skin: SkinnedMesh; vertex: number }
const spot = new Vector3()
/** The points of a model that move with the bones of one foot. */
const solesOf = (body: Object3D, bones: RegExp): Sole[] => {
  const found: Sole[] = []
  body.traverse(skin => {
    if (!(skin instanceof SkinnedMesh)) return
    const [joints, weights] = [skin.geometry.getAttribute('skinIndex'), skin.geometry.getAttribute('skinWeight')]
    const isFoot = skin.skeleton.bones.map(bone => bones.test(bone.name))
    for (let vertex = 0; vertex < joints.count; vertex++) {
      const weight = [0, 1, 2, 3].reduce((sum, n) => sum + (isFoot[joints.getComponent(vertex, n)] ? weights.getComponent(vertex, n) : 0), 0)
      if (weight > 0.5) found.push({ skin, vertex })
    }
  })
  return found
}

/** The gap between her ankles when standing, at four feet tall. */
const STANCE = 0.085
const NAMETAG = { width: 0.052, height: 0.017 }

const person = async () => {
  const { body, clips } = await actor('woman')
  await rest()
  body.traverse(part => { part.frustumCulled = false })
  const woman = new Group()
  woman.add(body)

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
  const legs = (['Left', 'Right'] as const).map((side, i) => ({
    upper: bone(new RegExp(`${side}UpLeg`)), lower: bone(new RegExp(`${side}Leg`)), hand: bone(new RegExp(`${side}Foot`)), toes: bone(new RegExp(`${side}ToeBase`)),
    out: i === 0 ? 1 : -1,
  }))
  type Limb = { upper: Object3D; lower: Object3D; hand: Object3D }
  /** Puts a hand or foot on the target. If it is close, the elbow or knee bends towards `bent`. */
  const reach = ({ upper, lower, hand }: Limb, target: Vector3, amount: number, bent = new Vector3(0, -1, 0)) => {
    const [shoulder, elbow, wrist] = [placeOf(upper), placeOf(lower), placeOf(hand)]
    const [a, b] = [shoulder.distanceTo(elbow), elbow.distanceTo(wrist)]
    const way = target.clone().sub(shoulder)
    const distance = Math.min(way.length(), (a + b) * 0.999)
    way.normalize()
    const along = (a * a - b * b + distance * distance) / (2 * distance)
    const sideways = bent.clone().addScaledVector(way, -way.dot(bent)).normalize()
    const bend = shoulder.clone().addScaledVector(way, along).addScaledVector(sideways, Math.sqrt(Math.max(0, a * a - along * along)))
    aim(upper, lower, bend, amount)
    aim(lower, hand, target, amount)
  }
  const face = (target: Vector3) => { woman.rotation.y = Math.atan2(target.x - woman.position.x, target.z - woman.position.z) }
  /** `updateWorldMatrix` alone leaves skinned meshes behind their bones. */
  const settle = () => {
    woman.updateWorldMatrix(true, false)
    woman.updateMatrixWorld(true)
  }
  // Bones don't say how thick a shoe is, so this measures the shoes themselves.
  const soles = (['Left', 'Right'] as const).map(side => solesOf(body, new RegExp(`${side}(Foot|Toe)`)))
  const lowest = (sole: Sole[]) => Math.min(...sole.map(({ skin, vertex }) => woman.worldToLocal(skin.localToWorld(skin.getVertexPosition(vertex, spot))).y))
  /** Puts the lower shoe on the floor. */
  const plant = () => {
    body.position.y = 0
    settle()
    body.position.y = -Math.min(...soles.map(lowest))
  }
  /** Each foot's pose at the point in the walk where its shoe is flattest. */
  const flatFeet = legs.map(({ hand: foot, toes }, i) => Array.from({ length: 48 }, (_, n) => n / 48 * walk.duration).map(time => {
    mixer.setTime(time)
    settle()
    const heights = soles[i]!.map(({ skin, vertex }) => skin.localToWorld(skin.getVertexPosition(vertex, spot)).y)
    return { tipped: Math.max(...heights) - Math.min(...heights), foot: foot.getWorldQuaternion(new Quaternion()), toes: toes.quaternion.clone() }
  }).reduce((best, next) => next.tipped < best.tipped ? next : best))

  const stand = () => {
    mixer.setTime(0)
    settle()
    const turned = woman.getWorldQuaternion(new Quaternion())
    const [ahead, left] = [new Vector3(0, 0, 1).applyQuaternion(turned), new Vector3(1, 0, 0).applyQuaternion(turned)]
    const hips = placeOf(legs[0]!.upper).add(placeOf(legs[1]!.upper)).multiplyScalar(0.5)
    legs.forEach((leg, i) => {
      const [hip, knee, ankle] = [placeOf(leg.upper), placeOf(leg.lower), placeOf(leg.hand)]
      const length = (hip.distanceTo(knee) + knee.distanceTo(ankle)) * 0.995
      const under = hips.clone().addScaledVector(left, leg.out * STANCE / 2 * woman.scale.x).setY(hips.y - length)
      reach(leg, under, 1, ahead)
      leg.hand.quaternion.copy(leg.lower.getWorldQuaternion(new Quaternion()).invert().multiply(turned).multiply(flatFeet[i]!.foot))
      leg.toes.quaternion.copy(flatFeet[i]!.toes)
    })
    plant()
    for (const arm of arms) reach(arm, placeOf(arm.upper).add(new Vector3(0.001, -9, 0)), 0.9)
  }

  const pinNametag = () => {
    stand()
    settle()
    const [hit] = new Raycaster(new Vector3(0.048, 0.985, 1), new Vector3(0, 0, -1)).intersectObject(body, true)
    if (!hit?.face) throw new Error('The nametag missed her')
    const tag = new Mesh(new BoxGeometry(NAMETAG.width, NAMETAG.height, 0.003), new MeshBasicMaterial({ color: '#000000' }))
    tag.position.copy(hit.point).add(new Vector3(0, 0, 0.003))
    tag.lookAt(tag.position.clone().add(new Vector3(0.12, 0.1, 1)))
    woman.add(tag)
    settle()
    bone(/Spine2/).attach(tag)
  }
  pinNametag()

  return { woman, mixer, arms, reach, face, plant, stand }
}

/** The clerk who stays behind the counter. */
export const cashier = async (counter: Vector3) => {
  const { woman, stand, face } = await person()
  woman.position.copy(counter)
  return {
    body: woman,
    update(player: PlayerFor) {
      stand()
      face(player.feet)
    },
  }
}

/** The clerk who appears behind you at the pan. The counter is out of sight there, so you never see both. */
export const panHolder = async (spots: { beside: Vector3; pan: Vector3; grip: () => Vector3 }) => {
  const { woman, mixer, arms, reach, face, plant, stand } = await person()
  woman.visible = false

  /** Swings a hand up from her side and over to the handle. */
  const reachOver = (amount: number) => {
    const arm = arms[0]!
    const from = placeOf(arm.hand)
    const grip = spots.grip()
    const hold = grip.clone().addScaledVector(grip.clone().sub(spots.pan).normalize(), 0.05)
    const above = from.clone().lerp(hold, 0.55).add(new Vector3(0, 0.12, 0.3))
    const [first, second] = [from.clone().lerp(above, amount), above.clone().lerp(hold, amount)]
    reach(arm, first.lerp(second, amount), 1)
    aim(arm.hand, arm.knuckle, spots.pan, amount)
  }

  let doing: Doing = { kind: 'nowhere to be seen' }
  let [tilt, size, reached] = [0, 1, 0]
  const grow = (seconds: number) => {
    size += (GROWN - size) * (1 - Math.exp(-2.4 * seconds))
    woman.scale.setScalar(size)
  }
  const vanish = () => {
    doing = { kind: 'nowhere to be seen' }
    ;[size, reached] = [1, 0]
    woman.visible = false
    woman.scale.setScalar(size)
  }
  return {
    body: woman,
    /** Whether she has started to lift the pan. */
    get isLifting() { return tilt > 0.05 },
    /** Whether the pan is up. */
    get isDone() { return tilt > 0.5 },
    leave() {
      vanish()
      tilt = 0
    },
    /** How far she has turned the pan, from 0 to 1. */
    update(seconds: number, player: PlayerFor): number {
      const ahead = flat(player.looking).normalize()
      const toPan = flat(spots.pan.clone().sub(player.feet))
      const isLooking = toPan.length() < NEAR_PAN && toPan.normalize().dot(ahead) > 0.6

      if (woman.visible && isBehindShelves([player.eye.position.x, player.eye.position.z], [woman.position.x, woman.position.z])) vanish()

      doing = match(doing)
        .returnType<Doing>()
        .with({ kind: 'nowhere to be seen' }, now => {
          tilt *= Math.exp(-2.5 * seconds)
          if (!isLooking) return now
          const left = new Vector3(ahead.z, 0, -ahead.x)
          woman.position.copy(flat(player.feet)).addScaledVector(ahead, -SHOULDER.behind).addScaledVector(left, SHOULDER.left)
          woman.visible = true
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
          if (way.length() < 0.05) return { kind: 'holding up the pan' }
          face(spots.beside)
          grow(seconds)
          woman.position.addScaledVector(way.clone().normalize(), Math.min(way.length(), PACE * seconds))
          mixer.update(seconds)
          plant()
          return now
        })
        .with({ kind: 'holding up the pan' }, now => {
          grow(seconds)
          stand()
          face(player.feet)
          if (reached === 1) tilt += (1 - tilt) * (1 - Math.exp(-1.3 * seconds))
          reached = Math.min(1, reached + seconds / SECONDS_TO_REACH)
          reachOver(MathUtils.smootherstep(reached, 0, 1))
          return now
        })
        .exhaustive()
      return tilt
    },
  }
}
