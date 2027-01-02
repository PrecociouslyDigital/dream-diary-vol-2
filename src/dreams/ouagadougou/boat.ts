import { Box3, BufferGeometry, Color, Float32BufferAttribute, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, Raycaster, Shape, ShapeGeometry, Vector2, Vector3, type Object3D } from 'three'
import { model } from '../../engine/assets.ts'
import { block, dice, dropPieces, piecesOf, shiftPieces } from '../../engine/kit.ts'

/** How high the water comes up the hull, in the model's own metres. */
const WATERLINE = 0.16

/** The outline of the hull just above the water, as half its width at each step along x. */
const measureHull = (hull: Object3D): readonly (readonly [x: number, half: number])[] => {
  const widest = new Map<number, number>()
  const EVERY = 0.25
  hull.updateMatrixWorld(true)
  hull.traverse(part => {
    if (!(part instanceof Mesh)) return
    const position = part.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const { x, y, z } = new Vector3().fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld)
      if (y > WATERLINE + 0.3) continue
      const step = Math.round(x / EVERY)
      widest.set(step, Math.max(widest.get(step) ?? 0, Math.abs(z)))
    }
  })
  // Some steps only hold a rib, which is narrower than the hull. Keeping only the convex outline skips those.
  const outline: (readonly [number, number])[] = []
  for (const next of [...widest].toSorted(([a], [b]) => a - b).map(([step, half]) => [step * EVERY, half] as const)) {
    for (;;) {
      const [a, b] = outline.slice(-2)
      if (!a || !b || (b[1] - a[1]) * (next[0] - a[0]) > (next[1] - a[1]) * (b[0] - a[0])) break
      outline.pop()
    }
    outline.push(next)
  }
  return outline
}

/** An invisible lid that stops the river being drawn inside the boat. Everything in the boat has to be drawn before it. */
const buildLid = (hull: Object3D): Mesh => {
  const outline = measureHull(hull)
  const side = (way: 1 | -1) => outline.map(([x, half]) => new Vector2(x, way * Math.max(0, half - 0.02)))
  const lid = new Mesh(new ShapeGeometry(new Shape([...side(1), ...side(-1).toReversed()])).rotateX(-Math.PI / 2), new MeshBasicMaterial({ colorWrite: false }))
  lid.position.y = WATERLINE + 0.05
  return lid
}

/** The oar's outline. Each entry is metres down from the rowlock, then half the thickness across and along the boat. */
const OAR = [
  [-1.02, 0.012, 0.012], [-1, 0.021, 0.02], [-0.86, 0.023, 0.021], [-0.78, 0.019, 0.018], [-0.5, 0.024, 0.022], [0, 0.03, 0.026], [0.6, 0.028, 0.023], [1.15, 0.026, 0.02],
  [1.5, 0.033, 0.017], [1.8, 0.052, 0.014], [2.15, 0.071, 0.011], [2.6, 0.08, 0.009], [2.95, 0.078, 0.008], [3.02, 0.066, 0.007], [3.05, 0.03, 0.004],
] as const
const [AROUND, ALONG] = [16, 64]
const oarAt = (down: number): readonly [across: number, along: number] => {
  const i = Math.max(1, OAR.findIndex(([at]) => at >= down))
  const [[from, ...a], [to, ...b]] = [OAR[i - 1]!, OAR[i]!]
  const t = MathUtils.smoothstep(down, from, to)
  return [MathUtils.lerp(a[0], b[0], t), MathUtils.lerp(a[1], b[1], t)]
}
const shapeOar = (): BufferGeometry => {
  const [position, uv, colour, index]: [number[], number[], number[], number[]] = [[], [], [], []]
  const [dry, wet] = [new Color('#6f6355'), new Color('#2c261f')]
  const random = dice(33)
  const [top, tip] = [OAR[0][0], OAR.at(-1)![0]]
  const streaks = Array.from({ length: AROUND }, () => random.between(0.72, 1.12))
  const rings = [...new Set([...Array.from({ length: ALONG }, (_, i) => MathUtils.lerp(top, tip, i / (ALONG - 1))), ...OAR.map(([down]) => down)])].toSorted((a, b) => a - b)
  rings.forEach((down, ring) => {
    // Hand-cut wood is never quite even or straight.
    const [across, along] = oarAt(down).map(n => n * random.between(0.95, 1.05)) as [number, number]
    const [bendX, bendZ] = [0.014 * Math.sin(down * 1.3 + 0.4), 0.01 * Math.sin(down * 2.1)]
    const shade = dry.clone().lerp(wet, MathUtils.smoothstep(down, 1.2, 1.9) * 0.8).multiplyScalar(1 - 0.35 * MathUtils.smoothstep(down, -0.7, -0.95))
    for (let i = 0; i <= AROUND; i++) {
      const angle = i / AROUND * Math.PI * 2
      // Flat-sided, with soft edges.
      const squared = (n: number) => Math.sign(n) * Math.abs(n) ** 0.58
      position.push(bendX + squared(Math.cos(angle)) * across, -down, bendZ + squared(Math.sin(angle)) * along)
      uv.push(i / AROUND * 0.45, down)
      const worn = streaks[i % AROUND]! * random.between(0.9, 1.06)
      colour.push(shade.r * worn, shade.g * worn, shade.b * worn)
      if (ring === 0 || i === 0) continue
      const [a, b] = [ring * (AROUND + 1) + i, (ring - 1) * (AROUND + 1) + i]
      index.push(a, b, b - 1, a, b - 1, a - 1)
    }
  })
  const shape = new BufferGeometry()
  shape.setAttribute('position', new Float32BufferAttribute(position, 3))
  shape.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  shape.setAttribute('color', new Float32BufferAttribute(colour, 3))
  shape.setIndex(index)
  shape.computeVertexNormals()
  return shape
}

/** The model's two chairs. They are too wide for the hull, and stick out through it. */
const CHAIRS = [new Box3(new Vector3(-0.37, 0, 0.1), new Vector3(0.16, 1, 0.59)), new Box3(new Vector3(1.05, 0, -0.56), new Vector3(1.64, 1, -0.02))] as const
/** `seats` is where along the bench the cushions go. */
const BENCH = { y: 0.3, thick: 0.04, seats: [0.15, 1.3] } as const
/** Takes the chairs away, and leaves their cushions on the bench. */
const clearChairs = (hull: Object3D) => {
  const chairOf = (piece: Box3) => CHAIRS.findIndex(chair => chair.containsBox(piece))
  const isCushion = ({ min, max }: Box3) => min.y > 0.435 && max.y < 0.56 && max.y - min.y > 0.06 || min.y > 0.49 && max.y < 0.53
  dropPieces(hull, piece => chairOf(piece) >= 0 && !isCushion(piece))
  shiftPieces(hull, piece => {
    const i = chairOf(piece)
    if (i < 0) return undefined
    const middle = CHAIRS[i]!.getCenter(new Vector3())
    return new Vector3(BENCH.seats[i]! - middle.x, BENCH.y + BENCH.thick / 2 - 0.445, -middle.z)
  })
}

/** Lays the cloth on the stern over the deck, which it would otherwise cut through. */
const drapeCloth = (hull: Object3D) => {
  const parts: Mesh[] = []
  hull.traverse(part => { if (part instanceof Mesh) parts.push(part) })
  const isCloth = ({ min, max }: Box3) => max.x < -3.5 && min.y > 0.7 && max.x - min.x > 1
  const down = new Raycaster()
  for (const { geometry } of parts) {
    const position = geometry.getAttribute('position')
    const at = (i: number) => new Vector3().fromBufferAttribute(position, i)
    const cloth = piecesOf(geometry).find(corners => isCloth(new Box3().setFromPoints(corners.map(at))))
    if (!cloth) continue
    const normal = geometry.getAttribute('normal')
    for (const i of cloth) {
      const { x, y, z } = at(i)
      down.set(new Vector3(x, 3, z), new Vector3(0, -1, 0))
      const deck = down.intersectObjects(parts.filter(part => part.geometry !== geometry))[0]?.point.y
      if (deck !== undefined) position.setY(i, Math.max(y, deck + (normal.getY(i) > 0 ? 0.022 : 0.01)))
    }
    geometry.computeVertexNormals()
  }
}

/** The gondola and its oar. The oar turns about the rowlock that holds it. */
export const buildBoat = async (wood: MeshStandardMaterial): Promise<{ gondola: Group; oar: Object3D }> => {
  const hull = await model('gondola')
  clearChairs(hull)
  drapeCloth(hull)
  const lid = buildLid(hull)
  const boards = new Mesh(block(6.4, BENCH.thick, 0.78), Object.assign(wood.clone(), { vertexColors: false, color: new Color('#6a4a30') }))
  boards.position.set(-0.4, BENCH.y, 0)
  const oar = new Group().add(new Mesh(shapeOar(), Object.assign(wood.clone(), { map: null, roughnessMap: null, metalnessMap: null, roughness: 1, metalness: 0, envMapIntensity: 0.25 })))
  oar.position.set(-2.7, 0.78, 0.62)
  const inside = new Group().add(hull, boards)
  inside.traverse(part => { part.renderOrder = -3 })
  lid.renderOrder = -2
  return { gondola: new Group().add(inside, lid, oar), oar }
}
