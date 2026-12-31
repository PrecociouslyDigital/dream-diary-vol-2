import { BoxGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three'
import type { Metres } from '../../engine/dream.ts'

export type Box = { from: Metres; to: Metres }
const REACH = 4.5

/** The first block along the line of sight that is close enough to touch. */
export const lookAtBlock = (eye: Vector3, looking: Vector3, blockAt: (x: number, y: number, z: number) => Box | undefined): Box | undefined => {
  const cell = [Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z)] as [number, number, number]
  const way = looking.toArray()
  const start = eye.toArray()
  const step = way.map(Math.sign)
  const next = way.map((w, i) => w === 0 ? Infinity : ((w > 0 ? cell[i]! + 1 : cell[i]!) - start[i]!) / w)
  const stride = way.map(w => Math.abs(1 / w))
  for (let distance = 0; distance < REACH;) {
    const found = blockAt(...cell)
    if (found) return found
    const axis = next.indexOf(Math.min(...next))
    distance = next[axis]!
    cell[axis]! += step[axis]!
    next[axis]! += stride[axis]!
  }
  return undefined
}

/** The thin black outline around whatever block you're looking at. */
export const buildOutline = () => {
  const lines = new LineSegments(new EdgesGeometry(new BoxGeometry(1, 1, 1)), new LineBasicMaterial({ color: 'black', transparent: true, opacity: 0.45 }))
  return {
    lines,
    show(box: Box | undefined) {
      lines.visible = box !== undefined
      if (!box) return
      const [from, to] = [new Vector3(...box.from), new Vector3(...box.to)]
      lines.position.copy(from).add(to).multiplyScalar(0.5)
      lines.scale.copy(to).sub(from).addScalar(0.004)
    },
  }
}

const SWING = 0.3
/** Your own arm, which swings when you punch. */
export const buildArm = () => {
  const skin = ['#a57457', '#8e6249', '#b98468', '#7d5540', '#ad7a5c', '#8e6249'].map(color => new MeshBasicMaterial({ color, depthTest: false }))
  const sleeve = ['#0a9a9a', '#088080', '#0cb0b0', '#077070', '#0aa0a0', '#088080'].map(color => new MeshBasicMaterial({ color, depthTest: false }))
  const arm = new Group()
  const forearm = new Mesh(new BoxGeometry(0.17, 0.17, 0.62), skin)
  const cuff = new Mesh(new BoxGeometry(0.18, 0.18, 0.24), sleeve)
  cuff.position.z = 0.4
  arm.add(cuff, forearm)
  cuff.renderOrder = 998
  forearm.renderOrder = 999
  let swung = 1
  return {
    arm,
    swing() { swung = 0 },
    update(seconds: number, eye: Object3D, walked: number) {
      swung = Math.min(1, swung + seconds / SWING)
      const [out, over] = [Math.sin(Math.sqrt(swung) * Math.PI), Math.sin(swung * Math.PI)]
      const sway = Math.sin(walked * 2.1) * 0.012
      arm.position.set(0.46 - out * 0.32 + sway, -0.46 + over * 0.16 - Math.abs(sway), -0.62 - out * 0.12)
      arm.rotation.set(0.42 - over * 0.5, 0.32 + out * 0.75, 0.05)
      arm.updateMatrix()
      arm.matrixWorld.multiplyMatrices(eye.matrixWorld, arm.matrix)
      arm.matrixWorld.decompose(arm.position, arm.quaternion, arm.scale)
    },
  }
}
