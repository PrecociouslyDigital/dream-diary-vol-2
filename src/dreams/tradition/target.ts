import {
  CanvasTexture, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Shape, SphereGeometry, SRGBColorSpace, Vector2, Vector3,
} from 'three'
import { material } from '../../engine/assets.ts'
import { Batch, block, dice } from '../../engine/kit.ts'
import { fling } from '../../engine/pistol/flung.ts'
import type { Surface } from '../../engine/physics.ts'

/** The outline of the card, from the knee up. Metres, with y up from its bottom edge. It holds a knife over its head, on the viewer's right. */
const outline = (() => {
  const shape = new Path()
  shape.moveTo(-0.19, 0)
  shape.bezierCurveTo(-0.2, 0.14, -0.215, 0.24, -0.2, 0.36)
  shape.bezierCurveTo(-0.24, 0.37, -0.29, 0.36, -0.3, 0.42)
  shape.bezierCurveTo(-0.32, 0.55, -0.31, 0.66, -0.295, 0.78)
  shape.bezierCurveTo(-0.28, 0.87, -0.2, 0.895, -0.075, 0.925)
  shape.bezierCurveTo(-0.06, 0.935, -0.06, 0.96, -0.068, 0.985)
  shape.bezierCurveTo(-0.108, 1.03, -0.112, 1.1, -0.1, 1.14)
  shape.bezierCurveTo(-0.08, 1.215, 0.08, 1.215, 0.1, 1.14)
  shape.bezierCurveTo(0.112, 1.1, 0.108, 1.03, 0.068, 0.985)
  shape.bezierCurveTo(0.06, 0.96, 0.06, 0.935, 0.075, 0.925)
  shape.bezierCurveTo(0.15, 0.905, 0.2, 0.9, 0.235, 0.915)
  // The raised arm.
  shape.bezierCurveTo(0.27, 0.95, 0.285, 1.02, 0.285, 1.1)
  shape.bezierCurveTo(0.262, 1.13, 0.258, 1.18, 0.275, 1.21)
  // The knife points in over the head.
  shape.lineTo(0.262, 1.225)
  shape.lineTo(0.25, 1.215)
  shape.lineTo(0.243, 1.232)
  shape.bezierCurveTo(0.17, 1.27, 0.09, 1.32, 0.035, 1.375)
  shape.bezierCurveTo(0.12, 1.37, 0.2, 1.33, 0.262, 1.272)
  shape.lineTo(0.27, 1.288)
  shape.lineTo(0.285, 1.278)
  shape.bezierCurveTo(0.31, 1.285, 0.345, 1.27, 0.352, 1.235)
  shape.bezierCurveTo(0.368, 1.2, 0.365, 1.15, 0.35, 1.11)
  shape.bezierCurveTo(0.375, 0.98, 0.37, 0.86, 0.315, 0.78)
  shape.bezierCurveTo(0.27, 0.72, 0.235, 0.66, 0.228, 0.56)
  shape.bezierCurveTo(0.222, 0.48, 0.21, 0.42, 0.2, 0.36)
  shape.bezierCurveTo(0.215, 0.24, 0.2, 0.14, 0.19, 0)
  shape.closePath()
  return shape.getPoints(14)
})()
const CARD = { left: -0.34, right: 0.39, top: 1.4, thick: 0.007 }
const [WIDE, TALL] = [CARD.right - CARD.left, CARD.top]
/** How high the bottom of the card is off the floor. */
const STANDS = 0.44
/** The middle of the scoring rings, on the chest. */
const MIDDLE = { x: 0, y: 0.68 }
const SCALE = 900
const SIZE = { width: Math.round(WIDE * SCALE), height: Math.round(TALL * SCALE) }

const pen = () => Object.assign(document.createElement('canvas'), SIZE).getContext('2d')!
const toPixels = ({ x, y }: { x: number; y: number }) => [(x - CARD.left) * SCALE, (TALL - y) * SCALE] as const
const picture = (canvas: HTMLCanvasElement) => {
  const made = new CanvasTexture(canvas)
  made.colorSpace = SRGBColorSpace
  made.anisotropy = 8
  return made
}

/** Black, with a pale edge where it was cut out, and the thin rings that shots are scored by. */
const printFace = () => {
  const draw = pen()
  draw.fillStyle = '#e6e1d2'
  draw.fillRect(0, 0, SIZE.width, SIZE.height)
  const trace = () => {
    draw.beginPath()
    outline.forEach((point, i) => i === 0 ? draw.moveTo(...toPixels(point)) : draw.lineTo(...toPixels(point)))
    draw.closePath()
  }
  trace()
  draw.fillStyle = '#17171a'
  draw.fill()
  trace()
  draw.lineWidth = 11
  draw.strokeStyle = '#e6e1d2'
  draw.stroke()
  draw.save()
  trace()
  draw.clip()
  draw.strokeStyle = 'rgb(226 221 206 / 0.8)'
  draw.lineWidth = 2.2
  for (const [wide, tall] of [[0.05, 0.075], [0.1, 0.15], [0.155, 0.232], [0.21, 0.315]] as const) {
    draw.beginPath()
    draw.ellipse(...toPixels(MIDDLE), wide * SCALE, tall * SCALE, 0, 0, Math.PI * 2)
    draw.stroke()
  }
  draw.beginPath()
  draw.ellipse(...toPixels({ x: 0, y: 1.085 }), 0.042 * SCALE, 0.055 * SCALE, 0, 0, Math.PI * 2)
  draw.stroke()
  draw.restore()
  return draw.canvas
}

const DROPS = 26
type Wound = { at: Vector2; for: number; runs: { x: number; speed: number; wide: number; delay: number }[]; splats: { x: number; y: number; size: number }[] }

/** A flat cut-out of someone with a knife, on a wooden stand. It bleeds when shot. */
export const buildTarget = async () => {
  const wood = await material('lumber', { color: '#d9bd8a' })
  const card = new ExtrudeGeometry(new Shape(outline), { depth: CARD.thick, bevelEnabled: false })
  card.translate(0, STANDS, -CARD.thick / 2)
  const [position, uv] = [card.getAttribute('position'), card.getAttribute('uv')]
  for (let i = 0; i < position.count; i++) uv.setXY(i, (position.getX(i) - CARD.left) / WIDE, (position.getY(i) - STANDS) / TALL)
  // Both flat sides come first. Splitting them lets the back be bare cardboard.
  const flat = card.groups[0]!
  card.clearGroups()
  card.addGroup(flat.start, flat.count / 2, 0)
  card.addGroup(flat.start + flat.count / 2, flat.count / 2, 1)
  card.addGroup(flat.start + flat.count, position.count - flat.count, 0)
  const bare = new MeshStandardMaterial({ color: '#6a543a', roughness: 0.95 })
  const body = new Mesh(card, [bare, new MeshStandardMaterial({ map: picture(printFace()), roughness: 0.72 })])

  const frame = new Batch()
  for (const x of [-0.13, 0.13]) frame.add(wood, block(0.038, 1.15, 0.019), { at: [x, 0.6, -0.014] })
  for (const x of [-0.13, 0.13]) frame.add(wood, block(0.038, 0.038, 0.46), { at: [x, 0.019, -0.01] })
  frame.add(wood, block(0.3, 0.038, 0.019), { at: [0, 0.2, -0.034] })

  const blood = pen()
  const stain = picture(blood.canvas)
  const wet = new Mesh(new PlaneGeometry(WIDE, TALL), new MeshStandardMaterial({ map: stain, transparent: true, roughness: 0.16, side: DoubleSide, depthWrite: false }))
  wet.position.set((CARD.left + CARD.right) / 2, STANDS + TALL / 2, CARD.thick / 2 + 0.001)
  const figure = new Group().add(body, frame.build(), wet)
  figure.traverse(part => { part.castShadow = part.receiveShadow = part !== wet })

  const red = new MeshStandardMaterial({ color: '#8a0508', roughness: 0.15 })
  const drops = Array.from({ length: DROPS }, (_, i) => new Mesh(new SphereGeometry(0.003 + (i % 5) * 0.0016, 8, 6), red))
  const spray = new Group().add(...drops)
  const random = dice(17)
  let wounds: Wound[] = []
  let flying: ReturnType<typeof fling>[] = []

  const paintBlood = () => {
    blood.clearRect(0, 0, SIZE.width, SIZE.height)
    for (const { at, for: since, runs, splats } of wounds) {
      const [x, y] = toPixels(at)
      const spread = 1 - Math.exp(-since * 14)
      blood.fillStyle = '#7d0407'
      blood.beginPath()
      for (let i = 0; i <= 40; i++) {
        const angle = i / 40 * Math.PI * 2
        const size = (17 + 24 * spread) * (1 + 0.2 * Math.sin(angle * 3 + x) + 0.12 * Math.sin(angle * 7 + y))
        blood.lineTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size)
      }
      blood.fill()
      for (const { x: dx, y: dy, size } of splats) {
        blood.beginPath()
        blood.arc(x + dx, y + dy, size * spread, 0, Math.PI * 2)
        blood.fill()
      }
      for (const { x: dx, speed, wide, delay } of runs) {
        const long = Math.max(0, since - delay) * speed
        if (long === 0) continue
        blood.beginPath()
        blood.moveTo(x + dx - wide, y)
        blood.lineTo(x + dx - wide * 0.55, y + long)
        blood.arc(x + dx, y + long, wide * 0.95, Math.PI, 0, true)
        blood.lineTo(x + dx + wide, y)
        blood.fill()
      }
      // The hole, with torn card around it.
      blood.fillStyle = '#c9b48f'
      blood.beginPath()
      for (let i = 0; i < 18; i++) {
        const [angle, size] = [i / 18 * Math.PI * 2, i % 2 ? 6.5 : 9.5]
        blood.lineTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size)
      }
      blood.fill()
      blood.fillStyle = '#050304'
      blood.beginPath()
      blood.arc(x, y, 5.6, 0, Math.PI * 2)
      blood.fill()
    }
    stain.needsUpdate = true
  }

  const reset = () => {
    wounds = []
    flying = []
    for (const drop of drops) drop.visible = false
    paintBlood()
  }
  reset()

  return {
    figure, spray,
    /** Stands it somewhere, turned to face `yaw` in radians. `rock` tips it from side to side, and `pitch` forwards. */
    stand(at: Vector3, yaw: number, rock = 0, pitch = 0) {
      figure.position.copy(at)
      figure.rotation.set(pitch, yaw, rock, 'YXZ')
      figure.updateMatrixWorld(true)
    },
    /** Shoots at it along a line. Returns whether it was hit, and if so, it starts to bleed. `way` is a unit vector. */
    shoot(from: Vector3, way: Vector3): boolean {
      const near = figure.worldToLocal(from.clone())
      const ahead = figure.worldToLocal(from.clone().add(way)).sub(near)
      const far = -near.z / ahead.z
      if (!(far > 0)) return false
      const [x, y] = [near.x + ahead.x * far, near.y + ahead.y * far - STANDS]
      const at = new Vector2(x, y)
      const isHit = outline.reduce((isIn, a, i) => {
        const b = outline[(i + outline.length - 1) % outline.length]!
        return (a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x ? !isIn : isIn
      }, false)
      if (!isHit) return false
      wounds.push({
        at, for: 0,
        runs: Array.from({ length: 5 }, (_, i) => ({ x: (i - 2) * 9 + random.between(-3, 3), speed: random.between(420, 1100), wide: random.between(2.5, 5.5), delay: random.between(0, 0.06) })),
        splats: Array.from({ length: 22 }, () => {
          const [angle, out] = [random.between(0, Math.PI * 2), random.between(30, 105)]
          return { x: Math.cos(angle) * out, y: Math.sin(angle) * out, size: random.between(1.5, 6) * (1 - out / 190) }
        }),
      })
      const spot = from.clone().addScaledVector(way, far)
      flying = drops.map(drop => {
        drop.visible = true
        drop.position.copy(spot).addScaledVector(way, -0.015)
        const scattered = new Vector3(random.between(-1, 1), random.between(-0.5, 1.1), random.between(-1, 1)).multiplyScalar(1.1)
        return fling(drop, { velocity: scattered.addScaledVector(way, -random.between(0.4, 2.6)), spin: new Vector3(), radius: 0.003, bounce: 0 })
      })
      paintBlood()
      return true
    },
    /** Makes the wounds spread and the blood fly. */
    update(seconds: number, surfaceAlong: (from: Vector3, way: Vector3, metres: number) => Surface | undefined) {
      if (wounds.length === 0) return
      for (const wound of wounds) wound.for += seconds
      for (const fly of flying) fly(seconds, surfaceAlong)
      paintBlood()
    },
    /** Cleans off every wound. */
    reset,
  }
}
