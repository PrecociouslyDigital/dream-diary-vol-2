import { BufferAttribute, CanvasTexture, Color, MathUtils, MeshBasicMaterial, PlaneGeometry, type BufferGeometry } from 'three'

/** How much light reaches the bottom of a fold, and how much reaches the cloth right under the top of the window. */
const CREASE = new Color(0.34, 0.31, 0.3)
const UNDER_LINTEL = 0.55

/** Cloth hanging in uneven folds, `width` metres wide once gathered. It is pinched at the top and loosens on the way down. */
export const curtain = ({ width, height, folds, phase, deep = 0.036, rows = 5 }: { width: number; height: number; folds: number; phase: number; deep?: number; rows?: number }, colour: Color): BufferGeometry => {
  const cloth = new PlaneGeometry(width, height, folds * 7, rows)
  const [position, uv] = [cloth.getAttribute('position'), cloth.getAttribute('uv')]
  const colours = new Float32Array(position.count * 3)
  const shade = new Color()
  for (let i = 0; i < position.count; i++) {
    const [across, fallen] = [position.getX(i) / width + 0.5, MathUtils.clamp(0.5 - position.getY(i) / height, 0, 1)]
    // Some folds are wider than others, and they lean a little.
    const turn = Math.PI * folds * across + phase + 0.55 * Math.sin(across * folds * 1.9 + phase * 3) + 0.5 * fallen * Math.sin(across * 9 + phase * 5)
    const ridge = Math.abs(Math.sin(turn)) ** 0.75
    const loose = 0.45 + 0.55 * Math.sqrt(fallen)
    position.setZ(i, (ridge * 2 - 1) * deep * loose)
    uv.setXY(i, position.getX(i) * 1.5, position.getY(i))
    const top = MathUtils.lerp(UNDER_LINTEL, 1, MathUtils.smoothstep(fallen * height, 0, 0.45))
    shade.copy(CREASE).lerp(new Color(1, 1, 1), MathUtils.lerp(1, ridge ** 1.3, 0.55 + 0.45 * loose)).multiply(colour).multiplyScalar(top).toArray(colours, i * 3)
  }
  cloth.setAttribute('color', new BufferAttribute(colours, 3))
  cloth.computeVertexNormals()
  return cloth
}

type Pen = CanvasRenderingContext2D
const oval = (pen: Pen, x: number, y: number, wide: number, tall: number, turn = 0) => { pen.beginPath(); pen.ellipse(x, y, wide, tall, turn, 0, Math.PI * 2); pen.fill() }
const outline = (pen: Pen, ...points: readonly (readonly [number, number])[]) => { pen.beginPath(); points.forEach(([x, y]) => pen.lineTo(x, y)); pen.closePath(); pen.fill() }
/** Metres across the square that each thing is drawn in. */
const SIZES = [1.15, 1, 0.78, 0.85] as const
/** Things that stand on a window sill, drawn in a square 100 wide with the sill at the bottom. */
const THINGS: readonly ((pen: Pen) => void)[] = [
  // A plant in a pot.
  pen => {
    outline(pen, [36, 74], [64, 74], [59, 100], [41, 100])
    for (const [lean, long] of [[-1.05, 34], [-0.6, 48], [-0.2, 55], [0.22, 50], [0.62, 44], [1.1, 32]] as const) {
      oval(pen, 50 + Math.sin(lean) * long * 0.62, 76 - Math.cos(lean) * long * 0.62, 5.5, long * 0.42, lean)
    }
  },
  // A lamp with a shade.
  pen => { outline(pen, [39, 28], [61, 28], [72, 58], [28, 58]); outline(pen, [48, 56], [52, 56], [52, 80], [48, 80]); oval(pen, 50, 84, 11, 14); outline(pen, [38, 96], [62, 96], [64, 100], [36, 100]) },
  // A cat, sitting.
  pen => {
    oval(pen, 50, 84, 17, 19); oval(pen, 50, 66, 11, 17); oval(pen, 50, 47, 11, 9.5)
    outline(pen, [40, 45], [41, 32], [48, 39]); outline(pen, [60, 45], [59, 32], [52, 39])
    pen.lineWidth = 5; pen.lineCap = 'round'; pen.beginPath(); pen.arc(66, 86, 11, 2, -0.9, true); pen.stroke()
  },
  // Books, leaning.
  pen => { for (const [x, wide, tall] of [[24, 7, 36], [32, 9, 42], [42, 6, 33], [49, 9, 39]] as const) pen.fillRect(x, 100 - tall, wide, tall); outline(pen, [60, 100], [67, 100], [79, 65], [73, 62]) },
]
const CELL = 256
/** The soft shadows of things behind a curtain. */
export const shadowsOnCloth = () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: CELL * THINGS.length, height: CELL })
  const pen = canvas.getContext('2d')!
  pen.filter = 'blur(5px)'
  THINGS.forEach((draw, i) => { pen.setTransform(CELL / 100, 0, 0, CELL / 100, i * CELL, 0); draw(pen) })
  return new MeshBasicMaterial({ map: new CanvasTexture(canvas), color: '#1d1814', transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 })
}
/** Shows one of those shadows at the bottom of a curtain made with `curtain`. `middle` is how far along from the middle of the cloth it stands. */
export const shadowOn = (cloth: BufferGeometry, thing: number, middle: number): BufferGeometry => {
  const shadow = cloth.clone()
  shadow.computeBoundingBox()
  const bottom = shadow.boundingBox!.min.y + 0.09
  const [position, uv] = [shadow.getAttribute('position'), shadow.getAttribute('uv')]
  const size = SIZES[thing % SIZES.length]!
  for (let i = 0; i < position.count; i++) {
    const across = MathUtils.clamp((position.getX(i) - middle) / size + 0.5, 0.01, 0.99)
    uv.setXY(i, (thing % THINGS.length + across) / THINGS.length, (position.getY(i) - bottom) / size)
  }
  return shadow
}
