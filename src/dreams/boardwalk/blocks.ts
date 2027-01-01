import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, NearestFilter, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'
import type { Metres } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'
import { rest } from '../../engine/pace.ts'

type Rgb = readonly [number, number, number]
type Paint = (x: number, y: number, random: ReturnType<typeof dice>) => Rgb | 'clear'

const shade = (c: Rgb, by: number): Rgb => [c[0] * by, c[1] * by, c[2] * by]

const GRASS: Rgb = [122, 174, 76]
const DIRT: readonly [Rgb, ...Rgb[]] = [[134, 96, 67], [121, 85, 58], [150, 108, 74], [89, 61, 41], [116, 90, 70]]

const planks = (colour: Rgb): Paint => (x, y, r) =>
  y % 4 === 3 || x === (Math.floor(y / 4) % 2 === 0 ? 7 : 15)
    ? shade(colour, 0.62)
    : shade(colour, r.between(0.9, 1.06) - (r.chance(0.12) ? 0.12 : 0))
const log = (colour: Rgb): Paint => (x, _y, r) => shade(colour, (x % 4 === 0 ? 0.68 : 1) * r.between(0.85, 1.12))
const wool = (colour: Rgb): Paint => (x, y, r) => shade(colour, r.between(0.9, 1.04) - ((x + y * 3) % 5 === 0 ? 0.07 : 0))
const flower = (petal: Rgb, size: number): Paint => (x, y) =>
  y >= 7 + size / 2 && x === 7 ? [58, 118, 36] : Math.hypot(x - 7, y - 7) < size / 2 ? petal : 'clear'

const SKINS = {
  grassTop: (_x, _y, r) => shade(GRASS, r.between(0.78, 1.08)),
  grassSide: (x, y, r) => y < 3 + ((x * 7 + 3) % 5 > 2 ? 1 : 0) - ((x * 5) % 3 === 0 ? 1 : 0) ? shade(GRASS, r.between(0.72, 1)) : r.pick(DIRT),
  dirt: (_x, _y, r) => r.pick(DIRT),
  sand: (_x, _y, r) => shade([219, 207, 160], r.between(0.92, 1.04)),
  oak: planks([170, 137, 82]),
  spruce: planks([116, 85, 50]),
  birch: planks([200, 184, 128]),
  acacia: planks([172, 94, 52]),
  oakLog: log([104, 82, 50]),
  spruceLog: log([62, 42, 24]),
  doorTop: (x, y, r) => {
    const isFrame = x < 2 || x > 13 || y < 2 || y > 12 || x === 7 || x === 8 || y === 7
    return isFrame ? shade([150, 116, 66], (x === 1 || x === 14 || y === 1) ? 0.72 : r.between(0.92, 1.05)) : 'clear'
  },
  doorBottom: (x, y, r) => {
    if (y === 2 && x === 12) return [70, 70, 74]
    const isGroove = x === 1 || x === 14 || ((x === 4 || x === 11) && y > 2 && y < 13) || ((y === 3 || y === 12) && x > 3 && x < 12)
    return shade([150, 116, 66], isGroove ? 0.72 : r.between(0.92, 1.05))
  },
  leaves: (_x, _y, r) => r.chance(0.24) ? 'clear' : shade([70, 122, 38], r.between(0.55, 1.15)),
  water: (x, y, r) => shade([58, 98, 214], 0.94 + 0.12 * Math.sin((x + Math.sin(y * 0.8) * 2) * 0.8) * Math.sin(y * 1.2) + r.between(-0.02, 0.02)),
  blades: (x, y, r) => (y > 15 - (4 + ((x * 11) % 9)) && x % 2 === (y < 9 ? 1 : 0)) || (y > 11 && r.chance(0.6)) ? shade(GRASS, r.between(0.7, 1.05)) : 'clear',
  poppy: flower([214, 40, 32], 6),
  dandelion: flower([250, 214, 50], 4),
  cobble: (x, y, r) => {
    const [cx, cy] = [(x + (Math.floor(y / 5) % 2) * 3) % 6, y % 5]
    return shade([134, 134, 134], cx === 0 || cy === 0 ? 0.62 : r.between(0.84, 1.12))
  },
  brick: (x, y, r) => y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 7 ? [166, 152, 142] : shade([152, 86, 70], r.between(0.88, 1.08)),
  glass: (x, y) => x === 0 || y === 0 || x === 15 || y === 15 ? [206, 232, 238] : (x + y === 7 || x + y === 9) && x < 7 ? [236, 248, 250] : 'clear',
  lamp: (x, y, r) => shade([255, 214, 120], (x + y * 3) % 7 < 2 ? 0.8 : r.between(0.95, 1.05)),
  goods: (x, y, r) => y % 8 === 7 || x === 0 || x === 15 ? shade([150, 116, 66], 0.8) : shade(r.pick([[176, 62, 52], [70, 110, 160], [86, 140, 74], [206, 172, 80], [120, 78, 150]]), 0.75 + (x % 3) * 0.12),
  hay: (x, y, r) => y === 4 || y === 11 ? [156, 44, 30] : shade([204, 170, 46], (x % 3 === 0 ? 0.82 : 1) * r.between(0.9, 1.08)),
  woolRed: wool([176, 46, 38]),
  woolWhite: wool([234, 236, 236]),
  woolYellow: wool([248, 198, 40]),
  woolCyan: wool([30, 140, 150]),
  woolGreen: wool([94, 124, 22]),
  woolOrange: wool([240, 118, 20]),
} satisfies Record<string, Paint>
export type Skin = keyof typeof SKINS
const SEE_THROUGH: ReadonlySet<Skin> = new Set(['glass', 'leaves', 'water', 'doorTop'])

export const texture = (skin: Skin, seed: number): Texture => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 16
  const context = canvas.getContext('2d')!
  const random = dice(seed)
  const paint: Paint = SKINS[skin]
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const colour = paint(x, y, random)
    if (colour === 'clear') continue
    context.fillStyle = `rgb(${colour.map(Math.round).join(' ')})`
    context.fillRect(x, y, 1, 1)
  }
  const result = new CanvasTexture(canvas)
  result.magFilter = NearestFilter
  result.colorSpace = SRGBColorSpace
  result.wrapS = result.wrapT = RepeatWrapping
  result.anisotropy = 8
  return result
}

type Corner = readonly [number, number, number]
type Four<T> = readonly [T, T, T, T]

/** The six sides of a block: which way each faces, how bright it is, and its corners anticlockwise from the bottom left. */
const SIDES = [
  { out: [0, 1, 0], light: 1, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { out: [0, -1, 0], light: 0.5, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { out: [0, 0, 1], light: 0.8, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { out: [0, 0, -1], light: 0.8, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
  { out: [1, 0, 0], light: 0.6, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { out: [-1, 0, 0], light: 0.6, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
] as const satisfies readonly { out: Corner; light: number; corners: Four<Corner> }[]

/** A Minecraft-style block world. Call `build` once, after placing everything. */
export class Blocks {
  readonly #cubes = new Map<string, Skin>()
  readonly #faces = new Map<Skin, { position: number[]; uv: number[]; colour: number[] }>()

  set(x: number, y: number, z: number, skin: Skin) { this.#cubes.set(`${x},${y},${z}`, skin) }
  has(x: number, y: number, z: number): boolean { return this.#cubes.has(`${x},${y},${z}`) }
  clear(x: number, y: number, z: number) { this.#cubes.delete(`${x},${y},${z}`) }
  #solid(x: number, y: number, z: number) {
    const skin = this.#cubes.get(`${x},${y},${z}`)
    return skin !== undefined && !SEE_THROUGH.has(skin)
  }

  /** Corners run anticlockwise from the texture's bottom left. */
  face(skin: Skin, corners: Four<Corner>, light: Four<number>, uv: Four<readonly [number, number]> = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const faces = this.#faces.get(skin) ?? { position: [], uv: [], colour: [] }
    this.#faces.set(skin, faces)
    for (const i of light[0] + light[2] > light[1] + light[3] ? [0, 1, 2, 0, 2, 3] as const : [1, 2, 3, 1, 3, 0] as const) {
      faces.position.push(...corners[i])
      faces.uv.push(...uv[i])
      faces.colour.push(light[i], light[i], light[i])
    }
  }

  /** A box smaller than a block, such as a fence post. */
  piece(skin: Skin, from: Metres, to: Metres) {
    const size = to.map((t, i) => t - from[i]!) as [number, number, number]
    for (const { out, light, corners } of SIDES) {
      const [u, v] = out[1] !== 0 ? [size[0], size[2]] : out[0] !== 0 ? [size[2], size[1]] : [size[0], size[1]]
      this.face(skin,
        corners.map(c => c.map((n, i) => from[i]! + n * size[i]!)) as unknown as Four<Corner>,
        [light, light, light, light], [[0, 0], [u, 0], [u, v], [0, v]])
    }
  }

  plant(skin: Skin, x: number, y: number, z: number) {
    const [a, b] = [0.1, 0.9]
    this.face(skin, [[x + a, y, z + a], [x + b, y, z + b], [x + b, y + 1, z + b], [x + a, y + 1, z + a]], [1, 1, 1, 1])
    this.face(skin, [[x + a, y, z + b], [x + b, y, z + a], [x + b, y + 1, z + a], [x + a, y + 1, z + b]], [1, 1, 1, 1])
  }

  async #cubeFaces() {
    for (const [key, skin] of this.#cubes) {
      await rest()
      const [x, y, z] = key.split(',').map(Number) as [number, number, number]
      for (const { out, light, corners } of SIDES) {
        const [nx, ny, nz] = [x + out[0], y + out[1], z + out[2]]
        if (this.#solid(nx, ny, nz) || this.#cubes.get(`${nx},${ny},${nz}`) === skin) continue
        const shadow = corners.map(corner => {
          const towards = corner.map((c, i) => out[i] === 0 ? c * 2 - 1 : 0) as [number, number, number]
          const [first, second] = towards.flatMap((t, i) => t === 0 ? [] : [towards.map((_, j) => i === j ? t : 0)]) as [number[], number[]]
          const beside = [first, second, towards].filter(([a, b, c]) => this.#solid(nx + a!, ny + b!, nz + c!)).length
          return (skin === 'lamp' ? 1.15 : light) * (1 - beside * 0.18)
        }) as unknown as Four<number>
        this.face(skin, corners.map(([a, b, c]) => [x + a, y + b, z + c]) as unknown as Four<Corner>, shadow)
      }
    }
  }

  async build(): Promise<Group> {
    await this.#cubeFaces()
    const group = new Group()
    let seed = 1
    for (const [skin, { position, uv, colour }] of this.#faces) {
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
      geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
      geometry.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3))
      const material = new MeshBasicMaterial({ map: texture(skin, seed++), vertexColors: true, alphaTest: 0.5, side: DoubleSide })
      if (skin === 'water') material.setValues({ transparent: true, opacity: 0.74, alphaTest: 0, depthWrite: false })
      group.add(new Mesh(geometry, material))
      await rest()
    }
    return group
  }
}
