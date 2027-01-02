import {
  BoxGeometry, CanvasTexture, EdgesGeometry, LineBasicMaterial, LineSegments, MathUtils, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, Scene,
  SRGBColorSpace, Vector3,
} from 'three'
import type { Metres } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'
import type { PlayerFor } from '../../engine/player.ts'

export type Box = { from: Metres; to: Metres }
const REACH = 4.5

/** The first block along the line of sight that is within reach. */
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

/** Minecraft animates in ticks and draws the frames in between them. */
const TICK = 1 / 20
const SWING_TICKS = 6

export type Swing = { tick: number | 'resting'; before: number; after: number }
export const RESTING: Swing = { tick: 'resting', before: 0, after: 0 }

/** Starts a swing, unless one is already in its first half. */
export const startSwing = (swing: Swing): Swing =>
  swing.tick === 'resting' || swing.tick >= SWING_TICKS / 2 ? { ...swing, tick: -1 } : swing

export const tickSwing = ({ tick, after }: Swing): Swing => {
  if (tick === 'resting') return { tick, before: after, after: 0 }
  const next = tick + 1
  return next >= SWING_TICKS ? { tick: 'resting', before: after, after: 0 } : { tick: next, before: after, after: next / SWING_TICKS }
}

/** How far through a swing the arm is, from 0 to 1. A swing that starts over runs on to its end first. */
export const swingAt = ({ before, after }: Swing, partial: number): number => {
  const gap = after - before
  return before + (gap < 0 ? gap + 1 : gap) * partial
}

const degrees = MathUtils.degToRad
const move = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z)
const turnX = (angle: number) => new Matrix4().makeRotationX(degrees(angle))
const turnY = (angle: number) => new Matrix4().makeRotationY(degrees(angle))
const turnZ = (angle: number) => new Matrix4().makeRotationZ(degrees(angle))
const chain = (...steps: Matrix4[]) => steps.reduce((all, step) => all.multiply(step), new Matrix4())

/** Where Minecraft puts an empty right hand in front of the camera, partway through a swing. */
export const handPose = (swing: number): Matrix4 => {
  const root = Math.sqrt(swing)
  const [across, up, forward] = [-0.3 * Math.sin(root * Math.PI), 0.4 * Math.sin(root * Math.PI * 2), -0.4 * Math.sin(swing * Math.PI)]
  return chain(
    move(across + 0.64, up - 0.6, forward - 0.72),
    turnY(45), turnY(Math.sin(root * Math.PI) * 70), turnZ(Math.sin(swing * swing * Math.PI) * -20),
    move(-1, 3.6, 3.5), turnZ(120), turnX(200), turnY(-135), move(5.6, 0, 0),
  )
}

const PIXEL = 1 / 16
const ARM = { width: 4, height: 12, depth: 4, sleeve: 4 }

const buildArm = (): Mesh => {
  const random = dice(12)
  const light = { side: 0.78, end: 0.6, front: 1 }
  const paint = (width: number, height: number, shade: number, kind: 'length' | 'shoulder' | 'fist') => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')!
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const isSleeve = kind === 'shoulder' || (kind === 'length' && y < ARM.sleeve)
      const [r, g, b] = isSleeve ? [0, 158, 158] : [178, 128, 102]
      const by = shade * random.between(0.9, 1.04)
      context.fillStyle = `rgb(${r! * by} ${g! * by} ${b! * by})`
      context.fillRect(x, y, 1, 1)
    }
    const map = new CanvasTexture(canvas)
    map.magFilter = map.minFilter = NearestFilter
    map.generateMipmaps = false
    map.colorSpace = SRGBColorSpace
    // Minecraft's models are built upside down.
    map.flipY = false
    return new MeshBasicMaterial({ map })
  }
  const { width, height, depth } = ARM
  const arm = new BoxGeometry(width * PIXEL, height * PIXEL, depth * PIXEL).translate(-1 * PIXEL, 4 * PIXEL, 0).translate(-5 * PIXEL, 2 * PIXEL, 0)
  return new Mesh(arm, [
    paint(depth, height, light.side, 'length'), paint(depth, height, light.side, 'length'),
    paint(width, depth, light.end, 'fist'), paint(width, depth, light.end, 'shoulder'),
    paint(width, height, light.front, 'length'), paint(width, height, light.front, 'length'),
  ])
}

/** Your own arm. It has a scene to itself, so that nothing in the world can cut through it. */
export const buildHand = () => {
  const scene = new Scene()
  const arm = buildArm()
  arm.matrixAutoUpdate = false
  scene.add(arm)
  let swing = RESTING
  let sinceTick = 0
  let lag: { yaw: number; pitch: number } | undefined
  return {
    scene,
    swing() { swing = startSwing(swing) },
    update(seconds: number, player: PlayerFor) {
      for (sinceTick += seconds; sinceTick >= TICK; sinceTick -= TICK) swing = tickSwing(swing)
      const { yaw, pitch } = player.pose
      lag ??= { yaw, pitch }
      const catchUp = 1 - 0.5 ** (seconds / TICK)
      lag.yaw += (yaw - lag.yaw) * catchUp
      lag.pitch += (pitch - lag.pitch) * catchUp
      arm.matrix.copy(chain(player.bob, turnX((lag.pitch - pitch) * 0.1), turnY((lag.yaw - yaw) * 0.1), handPose(swingAt(swing, sinceTick / TICK))))
      arm.matrixWorldNeedsUpdate = true
    },
  }
}
