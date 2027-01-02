import { CanvasTexture, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three'
import { arrive } from '../../engine/assets.ts'
import { dice } from '../../engine/kit.ts'

type Pen = CanvasRenderingContext2D
type Dice = ReturnType<typeof dice>
/** `colour` is what a surface looks like, and `height` is how far it sticks out, from black to white. */
type Pens = { colour: Pen; height: Pen }

const PIXELS = 1024
const canvasPen = (): Pen => Object.assign(document.createElement('canvas'), { width: PIXELS, height: PIXELS }).getContext('2d', { willReadFrequently: true })!

/** Turns a picture of heights into a normal map. */
export const normalsFrom = (height: Pen, strength: number): HTMLCanvasElement => {
  const { width, height: tall } = height.canvas
  const from = height.getImageData(0, 0, width, tall).data
  const at = (x: number, y: number) => from[(((y + tall) % tall) * width + (x + width) % width) * 4]! / 255
  const pen = Object.assign(document.createElement('canvas'), { width, height: tall }).getContext('2d')!
  const picture = pen.createImageData(width, tall)
  for (let y = 0; y < tall; y++) for (let x = 0; x < width; x++) {
    const [dx, dy] = [(at(x - 1, y) - at(x + 1, y)) * strength, (at(x, y + 1) - at(x, y - 1)) * strength]
    const long = Math.hypot(dx, dy, 1)
    picture.data.set([dx / long, dy / long, 1 / long, 1].map(n => Math.round((n * 0.5 + 0.5) * 255)), (y * width + x) * 4)
  }
  pen.putImageData(picture, 0, 0)
  return pen.canvas
}

/** A drawing that repeats every `metres`. */
export const texture = (canvas: HTMLCanvasElement, metres: readonly [across: number, up: number], isColour: boolean): CanvasTexture => {
  const made = new CanvasTexture(canvas)
  made.wrapS = made.wrapT = RepeatWrapping
  made.repeat.set(1 / metres[0], 1 / metres[1])
  made.anisotropy = 8
  if (isColour) made.colorSpace = SRGBColorSpace
  return made
}

/** Wraps a drawing around the edges, so that the texture tiles without seams. */
const everywhere = (pens: Pens, draw: (pens: Pens) => void) => {
  for (const x of [-PIXELS, 0, PIXELS]) for (const y of [-PIXELS, 0, PIXELS]) {
    for (const pen of [pens.colour, pens.height]) { pen.save(); pen.translate(x, y) }
    draw(pens)
    for (const pen of [pens.colour, pens.height]) pen.restore()
  }
}
const grain = (pen: Pen, random: Dice, count: number, size: number, alpha: number) => {
  for (let i = 0; i < count; i++) {
    pen.fillStyle = random.chance(0.5) ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`
    pen.fillRect(random.between(0, PIXELS), random.between(0, PIXELS), random.between(1, size), random.between(1, size))
  }
}
const crack = (pens: Pens, random: Dice, long: number) => {
  let [x, y, way] = [random.between(0, PIXELS), random.between(0, PIXELS), random.between(0, Math.PI * 2)]
  const points = Array.from({ length: long }, () => {
    way += random.between(-0.7, 0.7)
    x += Math.cos(way) * 9
    y += Math.sin(way) * 9
    return [x, y] as const
  })
  everywhere(pens, ({ colour, height }) => {
    for (const [pen, style, width] of [[colour, 'rgba(40,34,30,0.5)', 1.6], [height, 'rgba(0,0,0,0.7)', 2.4]] as const) {
      Object.assign(pen, { strokeStyle: style, lineWidth: width })
      pen.beginPath()
      for (const [px, py] of points) pen.lineTo(px, py)
      pen.stroke()
    }
  })
}

/** A wall of cast panels, each one storey tall, that decades of rain have run down. */
const drawWall = (pens: Pens, random: Dice) => {
  const { colour, height } = pens
  const [COLUMNS, ROWS] = [4, 4]
  const [wide, tall] = [PIXELS / COLUMNS, PIXELS / ROWS]
  grain(height, random, 9000, 5, 0.06)
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
    const [x, y] = [column * wide, row * tall]
    colour.fillStyle = random.chance(0.5) ? `rgba(255,255,255,${random.between(0, 0.13)})` : `rgba(30,26,24,${random.between(0, 0.13)})`
    colour.fillRect(x, y, wide, tall)
    height.fillStyle = `rgba(${random.chance(0.5) ? '255,255,255' : '0,0,0'},${random.between(0, 0.1)})`
    height.fillRect(x, y, wide, tall)
  }
  // Joints between the panels, and a ledge at each floor.
  for (let row = 0; row < ROWS; row++) {
    const y = row * tall
    colour.fillStyle = 'rgba(35,30,28,0.5)'
    colour.fillRect(0, y, PIXELS, 4)
    height.fillStyle = '#ffffff'
    height.fillRect(0, y - 16, PIXELS, 14)
    height.fillStyle = '#000000'
    height.fillRect(0, y, PIXELS, 5)
  }
  for (let column = 0; column < COLUMNS; column++) {
    colour.fillStyle = 'rgba(35,30,28,0.34)'
    colour.fillRect(column * wide, 0, 3, PIXELS)
    height.fillStyle = '#101010'
    height.fillRect(column * wide, 0, 4, PIXELS)
  }
  for (let i = 0; i < 26; i++) {
    const [x, y, w, h] = [random.between(0, PIXELS), random.between(0, PIXELS), random.between(20, 120), random.between(16, 80)]
    const pale = random.chance(0.5)
    const alpha = random.between(0.1, 0.34)
    everywhere(pens, ({ colour, height }) => {
      colour.fillStyle = pale ? `rgba(214,208,198,${alpha})` : `rgba(96,90,86,${alpha})`
      colour.fillRect(x, y, w, h)
      height.fillStyle = pale ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.25)'
      height.fillRect(x, y, w, h)
    })
  }
  // Dirt runs down from each ledge.
  for (let i = 0; i < 230; i++) {
    const [x, y, w, h] = [random.between(0, PIXELS), Math.floor(random.between(0, ROWS)) * tall, random.between(2, 20), tall * random.between(0.15, 1.1) ** 1.4]
    const alpha = random.between(0.06, 0.32)
    everywhere({ colour, height }, ({ colour }) => {
      const run = colour.createLinearGradient(0, y, 0, y + h)
      run.addColorStop(0, `rgba(44,38,34,${alpha})`)
      run.addColorStop(1, 'rgba(44,38,34,0)')
      colour.fillStyle = run
      colour.fillRect(x, y, w, h)
    })
  }
  for (let i = 0; i < 16; i++) crack(pens, random, 24)
}

/** Strips of roofing felt with patches, grit, and stains where water stands. */
const drawRoof = (pens: Pens, random: Dice) => {
  const { colour, height } = pens
  grain(height, random, 26000, 4, 0.14)
  grain(colour, random, 20000, 4, 0.08)
  for (let strip = 0; strip < 10; strip++) {
    const x = strip * PIXELS / 10
    colour.fillStyle = `rgba(${random.chance(0.5) ? '255,250,240' : '30,28,28'},${random.between(0.02, 0.16)})`
    colour.fillRect(x, 0, PIXELS / 10, PIXELS)
    colour.fillStyle = 'rgba(20,18,18,0.45)'
    colour.fillRect(x, 0, 4, PIXELS)
    height.fillStyle = '#e8e8e8'
    height.fillRect(x, 0, 9, PIXELS)
  }
  for (let i = 0; i < 22; i++) {
    const [x, y, w, h, alpha] = [random.between(0, PIXELS), random.between(0, PIXELS), random.between(30, 190), random.between(30, 150), random.between(0.12, 0.4)]
    const shade = random.pick(['40,38,40', '150,140,130', '70,66,64'])
    everywhere(pens, ({ colour, height }) => {
      colour.fillStyle = `rgba(${shade},${alpha})`
      colour.fillRect(x, y, w, h)
      height.fillStyle = 'rgba(255,255,255,0.35)'
      height.fillRect(x, y, w, h)
    })
  }
  for (let i = 0; i < 12; i++) {
    const [x, y, size] = [random.between(0, PIXELS), random.between(0, PIXELS), random.between(40, 170)]
    everywhere(pens, ({ colour }) => {
      const pool = colour.createRadialGradient(x, y, size * 0.3, x, y, size)
      pool.addColorStop(0, 'rgba(30,30,34,0.3)')
      pool.addColorStop(0.85, 'rgba(30,30,34,0.16)')
      pool.addColorStop(0.93, 'rgba(190,180,165,0.22)')
      pool.addColorStop(1, 'rgba(190,180,165,0)')
      colour.fillStyle = pool
      colour.fillRect(x - size, y - size, size * 2, size * 2)
    })
  }
}

const SIZES = { wall: [12, 12.8], roof: [10, 10] } as const
/** Weathered walls and roofs, for buildings seen up close. The texture of `base` shows under the wear. */
export const wornSurface = async (base: MeshStandardMaterial, kind: 'wall' | 'roof', seed: number): Promise<MeshStandardMaterial> => {
  await arrive(base.map)
  const [random, metres] = [dice(seed), SIZES[kind]]
  const pens = { colour: canvasPen(), height: canvasPen() }
  const { colour, height } = pens
  const [across, up] = [PIXELS / metres[0] / base.map!.repeat.x, PIXELS / metres[1] / base.map!.repeat.y]
  for (let x = 0; x < PIXELS; x += across) for (let y = 0; y < PIXELS; y += up) colour.drawImage(base.map!.image as CanvasImageSource, x, y, across, up)
  height.fillStyle = '#808080'
  height.fillRect(0, 0, PIXELS, PIXELS)
  if (kind === 'wall') drawWall(pens, random)
  else drawRoof(pens, random)
  return new MeshStandardMaterial({ map: texture(colour.canvas, metres, true), normalMap: texture(normalsFrom(height, 2.6), metres, false), vertexColors: true, roughness: kind === 'wall' ? 0.9 : 0.8 })
}
