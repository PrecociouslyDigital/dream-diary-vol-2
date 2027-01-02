import { DoubleSide, Float32BufferAttribute, InstancedMesh, MeshStandardMaterial, PlaneGeometry, type Matrix4 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { dice } from '../../engine/kit.ts'
import { normalsFrom, texture } from './surfaces.ts'

type Pen = CanvasRenderingContext2D
const penOf = (width: number, height: number): Pen => Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!

/** Cast bronze that has gone dark, with green in places. */
const drawBronze = (colour: Pen, height: Pen, seed: number) => {
  const { width, height: tall } = colour.canvas
  const random = dice(seed)
  colour.fillStyle = '#75634c'
  colour.fillRect(0, 0, width, tall)
  height.fillStyle = '#808080'
  height.fillRect(0, 0, width, tall)
  // Cloudy, with no direction to it, because streaks would look like wood.
  for (let i = 0; i < 620; i++) {
    const [x, y, size] = [random.between(0, width), random.between(0, tall), random.between(6, 80)]
    const cloud = colour.createRadialGradient(x, y, 0, x, y, size)
    const tint = random.pick(['92,128,112', '34,30,28', '34,30,28', '52,44,36', '168,140,98'])
    cloud.addColorStop(0, `rgba(${tint},${random.between(0.06, 0.22)})`)
    cloud.addColorStop(1, `rgba(${tint},0)`)
    colour.fillStyle = cloud
    colour.fillRect(x - size, y - size, size * 2, size * 2)
  }
  for (let i = 0; i < 9000; i++) {
    const [x, y, size] = [random.between(0, width), random.between(0, tall), random.between(1, 2.6)]
    colour.fillStyle = random.pick(['rgba(200,170,122,0.1)', 'rgba(24,20,18,0.14)', 'rgba(110,150,132,0.1)'])
    height.fillStyle = random.pick(['rgba(255,255,255,0.16)', 'rgba(0,0,0,0.2)'])
    for (const pen of [colour, height]) pen.fillRect(x, y, size, size)
  }
}

const METAL = { metalness: 0.7, roughness: 0.42 } as const
/** For posts and rails. Expects UVs in metres and vertex colours. */
export const bronze = (): MeshStandardMaterial => {
  const [colour, height] = [penOf(512, 512), penOf(512, 512)]
  drawBronze(colour, height, 41)
  return new MeshStandardMaterial({ ...METAL, map: texture(colour.canvas, [0.8, 0.8], true), normalMap: texture(normalsFrom(height, 1.2), [0.8, 0.8], false), vertexColors: true })
}

/** In pixels. */
const PANEL = { wide: 1024, tall: 544 } as const
/** Triangles cut out of a sheet, like the ones painted on the walls of houses in Tiébélé: a band of big lozenges between two zigzags. */
const cutouts = (): (readonly (readonly [number, number])[])[] => {
  const { wide, tall } = PANEL
  const [CELLS, EDGE, BAND, BAR] = [5, 26, 92, 11]
  const cell = (wide - EDGE * 2) / CELLS
  const holes: (readonly (readonly [number, number])[])[] = []
  /** Shrinks a triangle towards its middle, which leaves a bar between it and the next. */
  const cut = (...corners: readonly (readonly [number, number])[]) => {
    const [[ax, ay], [bx, by], [cx, cy]] = corners as [readonly [number, number], readonly [number, number], readonly [number, number]]
    const [a, b, c] = [Math.hypot(bx - cx, by - cy), Math.hypot(ax - cx, ay - cy), Math.hypot(ax - bx, ay - by)]
    const inside = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / (a + b + c)
    const centre = [(a * ax + b * bx + c * cx) / (a + b + c), (a * ay + b * by + c * cy) / (a + b + c)] as const
    const shrink = 1 - BAR / inside
    if (shrink > 0) holes.push(corners.map(([x, y]) => [centre[0] + (x - centre[0]) * shrink, centre[1] + (y - centre[1]) * shrink] as const))
  }
  for (let i = 0; i < CELLS; i++) {
    const [l, r, top, low] = [EDGE + i * cell, EDGE + (i + 1) * cell, EDGE + BAND, tall - EDGE - BAND]
    const [x, y] = [(l + r) / 2, (top + low) / 2]
    cut([l, top], [r, top], [x, y])
    cut([l, low], [r, low], [x, y])
    // The triangles at the sides meet the next cell's, and make a lozenge with a bar down its middle.
    cut([l, top], [l, low], [x, y])
    cut([r, top], [r, low], [x, y])
  }
  const TEETH = CELLS * 3
  const tooth = (wide - EDGE * 2) / TEETH
  for (const [from, to] of [[EDGE, EDGE + BAND], [tall - EDGE, tall - EDGE - BAND]] as const) for (let i = 0; i < TEETH; i++) {
    const l = EDGE + i * tooth
    cut([l, to], [l + tooth, to], [l + tooth / 2, from])
    if (i > 0) cut([l - tooth / 2, from], [l + tooth / 2, from], [l, to])
  }
  return holes
}

/** One sheet of bronze with a pattern cut out of it. */
const cutBronze = (): MeshStandardMaterial => {
  const { wide, tall } = PANEL
  const [colour, height] = [penOf(wide, tall), penOf(wide, tall)]
  drawBronze(colour, height, 42)
  const trace = (pen: Pen, corners: readonly (readonly [number, number])[]) => {
    pen.beginPath()
    for (const [x, y] of corners) pen.lineTo(x, y)
    pen.closePath()
  }
  for (const hole of cutouts()) {
    // The metal is worn down around each hole.
    for (const [width, style] of [[9, 'rgba(0,0,0,0.25)'], [5, 'rgba(0,0,0,0.5)']] as const) {
      Object.assign(height, { strokeStyle: style, lineWidth: width, lineJoin: 'round' })
      trace(height, hole)
      height.stroke()
    }
    Object.assign(colour, { strokeStyle: 'rgba(206,176,128,0.5)', lineWidth: 4, lineJoin: 'round' })
    trace(colour, hole)
    colour.stroke()
    colour.globalCompositeOperation = 'destination-out'
    colour.fillStyle = '#000'
    trace(colour, hole)
    colour.fill()
    colour.globalCompositeOperation = 'source-over'
  }
  return new MeshStandardMaterial({ ...METAL, map: texture(colour.canvas, [1, 1], true), normalMap: texture(normalsFrom(height, 1.6), [1, 1], false), vertexColors: true, alphaTest: 0.5, side: DoubleSide })
}

const [LAYERS, THICK] = [6, 0.016]
/** Cut-out panels. Each place in `places` is the middle of one, and stretches it from a square metre to its full size. */
export const buildPanels = (places: readonly Matrix4[]): InstancedMesh => {
  // Several sheets close together look like one thick one, with sides to its holes.
  const sheets = Array.from({ length: LAYERS }, (_, i) => {
    const sheet = new PlaneGeometry(1, 1).translate(0, 0, (i / (LAYERS - 1) - 0.5) * THICK)
    const shade = i === 0 || i === LAYERS - 1 ? 0.62 : 0.3
    return sheet.setAttribute('color', new Float32BufferAttribute(Array(12).fill(shade), 3))
  })
  const panels = new InstancedMesh(mergeGeometries(sheets), cutBronze(), places.length)
  places.forEach((place, i) => panels.setMatrixAt(i, place))
  return panels
}
