import { Bone, Float32BufferAttribute, MathUtils, Matrix4, Quaternion, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3, type BufferGeometry, type Material } from 'three'
import { piecesOf } from '../../engine/kit.ts'

// The model stands at the origin, facing +z, with its arms straight out. Distances are in metres. Her left is +x.
const { smoothstep } = MathUtils
const at = (x: number, y: number, z: number) => new Vector3(x, y, z)
const SIDES = { left: 1, right: -1 } as const
export type Side = keyof typeof SIDES

type Joint = 'hips' | 'spine' | 'chest' | 'neck' | 'head' | `${Side} ${'shoulder' | 'elbow' | 'wrist' | 'knuckles' | 'fingers' | 'hip' | 'knee' | 'ankle'}`
const middle = {
  hips: { at: at(0, 0.92, -0.03), on: undefined },
  spine: { at: at(0, 1.03, -0.03), on: 'hips' },
  chest: { at: at(0, 1.2, -0.04), on: 'spine' },
  neck: { at: at(0, 1.46, -0.05), on: 'chest' },
  head: { at: at(0, 1.55, -0.01), on: 'neck' },
} satisfies Partial<Record<Joint, { at: Vector3; on: Joint | undefined }>>
const limbs = {
  shoulder: { at: at(0.185, 1.39, -0.075), on: 'chest' },
  elbow: { at: at(0.43, 1.38, -0.078), on: 'shoulder' },
  wrist: { at: at(0.682, 1.366, -0.065), on: 'elbow' },
  knuckles: { at: at(0.768, 1.358, -0.062), on: 'wrist' },
  fingers: { at: at(0.808, 1.356, -0.062), on: 'knuckles' },
  hip: { at: at(0.09, 0.9, -0.03), on: 'hips' },
  knee: { at: at(0.08, 0.5, -0.045), on: 'hip' },
  ankle: { at: at(0.075, 0.11, -0.075), on: 'knee' },
} as const

const joints = new Map<Joint, { at: Vector3; on: Joint | undefined }>([
  ...Object.entries(middle) as [Joint, { at: Vector3; on: Joint | undefined }][],
  ...(Object.keys(SIDES) as Side[]).flatMap(side => Object.entries(limbs).map(([name, { at, on }]) => [
    `${side} ${name}` as Joint, { at: at.clone().setX(at.x * SIDES[side]), on: (on in limbs ? `${side} ${on}` : on) as Joint },
  ] as const)),
])
const names = [...joints.keys()]
/** Where a joint is while she stands. */
export const restOf = (joint: Joint): Vector3 => joints.get(joint)!.at

type Share = readonly [Joint, number]
/** Splits a share along a chain of joints. Each one takes over from the last between two distances. */
const along = (chain: readonly (readonly [joint: Joint, from: number, to: number])[], first: Joint, far: number): Share[] => {
  const shares: [Joint, number][] = [[first, 1]]
  for (const [joint, from, to] of chain) {
    const taken = smoothstep(far, from, to)
    for (const share of shares) share[1] *= 1 - taken
    shares.push([joint, taken])
  }
  return shares
}

/** Which joints move a point, given the box of the separate piece of her that it belongs to. */
const sharesOf = ({ x, y, z }: Vector3, piece: { low: number; high: number }): Share[] => {
  const side: Side = x < 0 ? 'right' : 'left'
  const out = Math.abs(x)
  if (piece.low > 1.38 && piece.high > 1.6 || y > 1.5) {
    const isHair = piece.low > 1.38 && piece.high > 1.6 && y < 1.53 && (z < 0 || out > 0.07)
    return isHair ? [['head', 1]] : along([['neck', 1.44, 1.49], ['head', 1.5, 1.545]], 'chest', y)
  }
  if (piece.high < 1.05 || y < 0.84) {
    const other: Side = side === 'left' ? 'right' : 'left'
    const nearer = 0.5 + 0.5 * smoothstep(out, 0, 0.03)
    const isLeg = 1 - smoothstep(y, 0.82, 0.97)
    const leg = (side: Side, part: number) => along([[`${side} knee`, 0.34, 0.46], [`${side} ankle`, 0.74, 0.81]], `${side} hip`, 0.9 - y).map(([joint, share]) => [joint, share * isLeg * part] as const)
    return [['hips', 1 - isLeg], ...leg(side, nearer), ...leg(other, 1 - nearer)]
  }
  const arm = smoothstep(out, 0.135, 0.235) * smoothstep(y, 1.2, 1.3)
  const trunk = along([['spine', 0.96, 1.08], ['chest', 1.1, 1.28]], 'hips', y)
  const limb = along([[`${side} elbow`, 0.385, 0.475], [`${side} wrist`, 0.655, 0.7], [`${side} knuckles`, 0.752, 0.784], [`${side} fingers`, 0.798, 0.818]], `${side} shoulder`, out)
  return [...trunk.map(([joint, share]) => [joint, share * (1 - arm)] as const), ...limb.map(([joint, share]) => [joint, share * arm] as const)]
}

/** Gives a standing figure a skeleton. */
export const rig = (standing: BufferGeometry, material: Material) => {
  const geometry = standing.clone()
  const position = geometry.getAttribute('position')
  const [indices, weights] = [new Uint16Array(position.count * 4), new Float32Array(position.count * 4)]
  for (const corners of piecesOf(geometry)) {
    const heights = corners.map(i => position.getY(i))
    const piece = { low: Math.min(...heights), high: Math.max(...heights) }
    for (const i of corners) {
      const shares = sharesOf(new Vector3().fromBufferAttribute(position, i), piece).filter(([, share]) => share > 0.001).toSorted((a, b) => b[1] - a[1]).slice(0, 4)
      const whole = shares.reduce((sum, [, share]) => sum + share, 0)
      shares.forEach(([joint, share], n) => { indices[i * 4 + n] = names.indexOf(joint); weights[i * 4 + n] = share / whole })
    }
  }
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4)).setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))

  const bones = new Map(names.map(name => [name, Object.assign(new Bone(), { name })]))
  const bone = (joint: Joint) => bones.get(joint)!
  for (const [name, { at, on }] of joints) {
    bone(name).position.copy(on ? at.clone().sub(restOf(on)) : at)
    if (on) bone(on).add(bone(name))
  }
  const body = new SkinnedMesh(geometry, material)
  body.add(bone('hips'))
  body.updateMatrixWorld(true)
  body.bind(new Skeleton([...bones.values()]))
  // The box around her standing up doesn't fit her once she sits.
  body.frustumCulled = false
  body.castShadow = body.receiveShadow = true
  return { body, bone }
}
export type Rig = ReturnType<typeof rig>

/** The rotation from one direction to another that also turns `facing.from` as near as it can to `facing.to`. */
const aim = (from: Vector3, to: Vector3, facing: { from: Vector3; to: Vector3 }): Quaternion => {
  const frame = (way: Vector3, side: Vector3) => {
    const x = way.clone().normalize()
    const z = x.clone().cross(side).normalize()
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z))
  }
  return frame(to, facing.to).multiply(frame(from, facing.from).invert())
}
const turnTo = (bone: Bone, turned: Quaternion) => {
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(turned))
  bone.updateMatrixWorld(true)
}

/** Where a hand goes. `bend` is the way the elbow points, `palm` the way the palm faces and `way` the way the fingers point. `curl` is in degrees. */
export type Reach = { wrist: Vector3; bend: Vector3; palm: Vector3; way: Vector3; curl: number }

/** Bends an arm so that the wrist ends up where it should, or as near as it can reach. All of `reach` is in the scene's coordinates. */
export const reachFor = ({ bone }: Rig, side: Side, { wrist, bend, palm, way, curl }: Reach) => {
  const out = at(SIDES[side], 0, 0)
  const [shoulder, elbow, hand] = [bone(`${side} shoulder`), bone(`${side} elbow`), bone(`${side} wrist`)]
  const lengths = { upper: restOf(`${side} shoulder`).distanceTo(restOf(`${side} elbow`)), lower: restOf(`${side} elbow`).distanceTo(restOf(`${side} wrist`)) }
  const from = shoulder.getWorldPosition(new Vector3())
  const line = wrist.clone().sub(from)
  const far = Math.min(line.length(), (lengths.upper + lengths.lower) * 0.999)
  line.normalize()
  const down = (far ** 2 + lengths.upper ** 2 - lengths.lower ** 2) / (2 * far)
  const aside = bend.clone().addScaledVector(line, -line.dot(bend)).normalize()
  const joint = from.clone().addScaledVector(line, down).addScaledVector(aside, Math.sqrt(Math.max(0, lengths.upper ** 2 - down ** 2)))
  const end = from.clone().addScaledVector(line, far)
  const [down_, towards] = [at(0, -1, 0), end.clone().sub(joint)]
  // The forearm twists halfway from the upper arm to the palm, as a real one does.
  turnTo(shoulder, aim(out, joint.clone().sub(from), { from: down_, to: towards.clone().add(at(0, -0.3, 0)) }))
  turnTo(elbow, aim(out, towards, { from: down_, to: palm }))
  turnTo(hand, aim(out, way, { from: down_, to: palm }))
  for (const name of ['knuckles', 'fingers'] as const) {
    const finger = bone(`${side} ${name}`)
    finger.rotation.set(0, 0, MathUtils.degToRad(-curl * SIDES[side]))
    finger.updateMatrixWorld(true)
  }
}
