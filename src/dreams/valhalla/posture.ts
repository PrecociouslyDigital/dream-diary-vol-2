import { Box3, BufferGeometry, Float32BufferAttribute, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { piecesOf } from '../../engine/kit.ts'

// The model stands at the origin, facing +z, with its arms held out. Distances are in metres.
const at = (x: number, y: number, z: number) => new Vector3(x, y, z)
const STANDING = { waist: at(0, 1, -0.06), neck: at(0, 1.46, 0.03), hip: at(0.14, 0.86, -0.05), knee: at(0.165, 0.46, -0.05), shoulder: at(0.22, 1.42, -0.09), elbow: at(0.4, 1.12, -0.09), wrist: at(0.52, 0.93, -0.02) }
/** How high his hips are when he sits, above the soles of his feet. */
const SEATED = 0.54
const BENT = { waist: 23, neck: 8, tilt: 11, hips: 78 }
/** One elbow is on the table with the cheek resting on that hand. The other arm lies beside the bowl, with the hand on its side. `palm` is the way the palm faces. */
const ARMS = {
  right: { elbow: at(-0.215, 0.82, 0.39), wrist: at(-0.135, 1.04, 0.395), palm: at(1, 0.1, -0.25) },
  left: { elbow: at(0.33, 0.83, 0.34), wrist: at(0.17, 0.831, 0.5), palm: at(-1, -0.15, -0.6) },
}

const mirror = (v: Vector3, side: number) => v.clone().setX(v.x * side)
const turn = (x: number, z = 0) => new Matrix4().makeRotationX(MathUtils.degToRad(x)).multiply(new Matrix4().makeRotationZ(MathUtils.degToRad(z)))
const about = (pivot: Vector3, turned: Matrix4, to = pivot) =>
  new Matrix4().makeTranslation(to).multiply(turned).multiply(new Matrix4().makeTranslation(pivot.clone().negate()))
/** The rotation from one direction to another. With `palm`, it also twists so that the palm faces `palm.to`. */
const swing = (from: Vector3, to: Vector3, palm?: { from: Vector3; to: Vector3 }) => {
  const turned = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()))
  if (!palm) return turned
  const axis = to.clone().normalize()
  const across = (v: Vector3) => v.clone().addScaledVector(axis, -axis.dot(v)).normalize()
  const [has, wants] = [across(palm.from.clone().transformDirection(turned)), across(palm.to)]
  return new Matrix4().makeRotationAxis(axis, Math.atan2(has.clone().cross(wants).dot(axis), has.dot(wants))).multiply(turned)
}

/** How each part of him moves when he sits down. */
const bones = () => {
  const { waist, neck, hip, knee, shoulder, elbow, wrist } = STANDING
  const hips = new Matrix4().makeTranslation(0, SEATED - hip.y, 0)
  const chest = hips.clone().multiply(about(waist, turn(BENT.waist)))
  const head = chest.clone().multiply(about(neck, turn(BENT.neck, BENT.tilt)))
  const sides = [-1, 1].map(side => {
    const thigh = hips.clone().multiply(about(mirror(hip, side), turn(-BENT.hips)))
    const shin = new Matrix4().makeTranslation(mirror(knee, side).applyMatrix4(thigh).sub(mirror(knee, side)))
    const arm = side < 0 ? ARMS.right : ARMS.left
    const [upper, lower] = [mirror(shoulder, side), mirror(elbow, side)]
    const raised = upper.clone().applyMatrix4(chest)
    const upperArm = about(upper, swing(lower.clone().sub(upper), arm.elbow.clone().sub(raised)), raised)
    const foreArm = about(lower, swing(mirror(wrist, side).sub(lower), arm.wrist.clone().sub(arm.elbow), { from: at(-side, 0, 0), to: arm.palm }), lower.clone().applyMatrix4(upperArm))
    return { thigh, shin, upperArm, foreArm }
  })
  return { hips, chest, head, sides: { right: sides[0]!, left: sides[1]! } }
}

type Share = { bone: Matrix4; weight: number }
const { smoothstep } = MathUtils
/** Splits one share between its own bone and the next. */
const split = ({ bone, weight }: Share, next: Matrix4, amount: number): Share[] => [{ bone, weight: weight * (1 - amount) }, { bone: next, weight: weight * amount }]

/** Makes his beard longer and fuller towards its tip. */
const fullerBeard = (spot: Vector3): Vector3 => {
  const { x, y, z } = spot
  if (z < 0.1 || y > 1.56) return spot
  const low = 1 - smoothstep(y, 1.41, 1.56)
  return at(x * (1 + 0.95 * low), y - 0.1 * low, z + 0.012 * low)
}

/** A copy of the standing model, sat down with his cheek in his hand. */
export const sitDown = (standing: BufferGeometry): BufferGeometry => {
  const { hips, chest, head, sides } = bones()
  const sideOf = (x: number) => x < 0 ? sides.right : sides.left

  const ofLegs = ({ x, y }: Vector3): Share[] => split({ bone: sideOf(x).thigh, weight: 1 }, sideOf(x).shin, 1 - smoothstep(y, 0.38, 0.53))
  const ofHead = ({ y, z }: Vector3): Share[] => split({ bone: chest, weight: 1 }, head, Math.max(smoothstep(y, 1.43, 1.53), smoothstep(z, 0.09, 0.13)))
  const ofTrunk = (spot: Vector3): Share[] => {
    const { x, y, z } = spot
    const side = sideOf(x)
    const { shoulder, elbow } = STANDING
    const [out, along] = [at(Math.abs(x), y, z).sub(shoulder), elbow.clone().sub(shoulder)]
    const down = out.dot(along) / along.lengthSq()
    const off = out.addScaledVector(along, -down).length()
    // The shoulders of his vest are wider than the sleeves in them.
    const reach = MathUtils.lerp(0.1, 0.19, smoothstep(Math.abs(x), 0.18, 0.225))
    const isArm = smoothstep(down, -0.16, 0.13) * (down > 0.75 ? 1 : 1 - smoothstep(off, reach, reach + 0.035)) * smoothstep(Math.abs(x), 0.16, 0.22 + 0.1 * smoothstep(1.02 - y, 0, 0.05))
    const body = split({ bone: hips, weight: 1 - isArm }, chest, smoothstep(y, 0.95, 1.2))
    // The apron lies over his lap, and hangs down past his knees. Both legs carry the middle of it.
    const lap = (1 - smoothstep(y, 0.78, 0.93)) * smoothstep(z, -0.15, -0.02)
    const left = smoothstep(x, -0.1, 0.1)
    return [
      ...split({ bone: side.upperArm, weight: isArm }, side.foreArm, smoothstep(down, 0.82, 1.14)),
      ...body.map(({ bone, weight }) => ({ bone, weight: weight * (1 - lap) })),
      ...[{ leg: sides.left, share: left }, { leg: sides.right, share: 1 - left }].flatMap(({ leg, share }) => split({ bone: leg.thigh, weight: (1 - isArm) * lap * share }, leg.shin, 1 - smoothstep(y, 0.4, 0.5))),
    ]
  }

  const seated = standing.clone()
  const [position, normal] = [standing.getAttribute('position'), standing.getAttribute('normal')]
  const [spots, facings] = [new Float32Array(position.count * 3), new Float32Array(position.count * 3)]
  const spotOf = (i: number) => new Vector3().fromBufferAttribute(position, i)
  for (const corners of piecesOf(standing)) {
    const { min, max } = new Box3().setFromPoints(corners.map(spotOf))
    const shares = max.y < 0.9 ? ofLegs : min.y > 1.3 ? ofHead : ofTrunk
    for (const i of corners) {
      const [spot, facing] = [new Vector3(), new Vector3()]
      const from = shares === ofHead ? fullerBeard(spotOf(i)) : spotOf(i)
      for (const { bone, weight } of shares(spotOf(i))) {
        if (weight === 0) continue
        spot.addScaledVector(from.clone().applyMatrix4(bone), weight)
        facing.addScaledVector(new Vector3().fromBufferAttribute(normal, i).transformDirection(bone), weight)
      }
      spot.toArray(spots, i * 3)
      facing.normalize().toArray(facings, i * 3)
    }
  }
  seated.deleteAttribute('tangent')
  return seated.setAttribute('position', new Float32BufferAttribute(spots, 3)).setAttribute('normal', new Float32BufferAttribute(facings, 3))
}
