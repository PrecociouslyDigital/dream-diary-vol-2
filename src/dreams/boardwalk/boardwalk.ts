import {
  BackSide, BoxGeometry, BufferAttribute, Color, Fog, Group, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, SphereGeometry,
} from 'three'
import type { DreamScene } from '../../engine/dream.ts'
import { dice } from '../../engine/kit.ts'
import type { Solid } from '../../engine/physics.ts'
import { Blocks, type Skin } from './blocks.ts'
import { pigman } from './pigman.ts'
import { buildShop, planShops } from './shops.ts'

const NEAR = 24
const FAR = -190
const [LEFT, RIGHT] = [-90, 130]
const WATER = 0.875
const DECK = 2
const [SHOPFRONT, RAILING] = [-4, 3]
const FOG = '#b9d2ff'

const noise = (seed: number) => {
  const lattice = (x: number, z: number) => dice(seed ^ Math.imul(x, 374761393) ^ Math.imul(z, 668265263)).roll()
  return (x: number, z: number) => {
    const [i, j] = [Math.floor(x), Math.floor(z)]
    const [u, v] = [MathUtils.smoothstep(x - i, 0, 1), MathUtils.smoothstep(z - j, 0, 1)]
    return MathUtils.lerp(
      MathUtils.lerp(lattice(i, j), lattice(i + 1, j), u),
      MathUtils.lerp(lattice(i, j + 1), lattice(i + 1, j + 1), u), v)
  }
}

/** The height of the land in blocks: plains behind the shops, and islands scattered across open water. */
const makeGround = () => {
  const [hills, shore, islands] = [noise(5), noise(9), noise(21)]
  return (x: number, z: number): number => {
    const inland = x < 0
      ? -x - (9 + 10 * shore(z / 26, 0.5))
      : (islands(x / 19, z / 24) - 0.66 - 0.5 * MathUtils.clamp((16 - x) / 10, 0, 1)) * 60
    if (inland < 0) return Math.max(-3, Math.floor(inland / 3.5))
    return 1 + Math.floor(Math.min(1, inland / (x < 0 ? 22 : 9)) * hills(x / 24, z / 24) * (x < 0 ? 6.5 : 3.5))
  }
}

const plantTree = (blocks: Blocks, random: ReturnType<typeof dice>, x: number, y: number, z: number) => {
  const trunk = 4 + Math.floor(random.between(0, 3))
  for (let level = trunk - 2; level <= trunk + 1; level++) {
    const reach = level < trunk ? 2 : 1
    for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
      const isCorner = Math.abs(i) === reach && Math.abs(j) === reach
      if (!isCorner || (level <= trunk && random.chance(0.5))) blocks.set(x + i, y + level, z + j, 'leaves')
    }
  }
  for (let level = 0; level < trunk; level++) blocks.set(x, y + level, z, 'oakLog')
}

const buildLand = (): Group => {
  const blocks = new Blocks()
  const random = dice(77)
  const heights = new Map<number, number>()
  const ground = makeGround()
  const height = (x: number, z: number) => {
    const key = (x + 500) * 2000 + z + 1000
    const known = heights.get(key) ?? ground(x, z)
    heights.set(key, known)
    return known
  }
  const isBeach = (x: number, z: number) => height(x, z) <= 1 && [-2, 2].some(d => height(x + d, z) < 1 || height(x, z + d) < 1)
  const sunk = (y: number) => y >= 1 ? 1 : Math.max(0.35, 1 + (y - 1) * 0.16)

  for (let x = LEFT; x < RIGHT; x++) for (let z = FAR; z < NEAR; z++) {
    const h = height(x, z)
    const top: Skin = h < 1 ? (random.chance(0.15) ? 'dirt' : 'sand') : isBeach(x, z) ? 'sand' : 'grassTop'
    const corner = (dx: number, dz: number) => {
      const taller = ([[dx, 0], [0, dz], [dx, dz]] as const).filter(([a, b]) => height(x + a, z + b) > h).length
      return (1 - taller * 0.2) * sunk(h)
    }
    blocks.face(top, [[x, h, z + 1], [x + 1, h, z + 1], [x + 1, h, z], [x, h, z]], [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)])

    const sides = [
      [0, 1, 0.8, [[0, 1], [1, 1]]], [0, -1, 0.8, [[1, 0], [0, 0]]],
      [1, 0, 0.6, [[1, 1], [1, 0]]], [-1, 0, 0.6, [[0, 0], [0, 1]]],
    ] as const
    for (const [dx, dz, light, [[ax, az], [bx, bz]]] of sides) {
      const neighbour = height(x + dx, z + dz)
      for (let y = neighbour; y < h; y++) {
        const skin: Skin = top === 'grassTop' ? (y === h - 1 ? 'grassSide' : 'dirt') : 'sand'
        const low = light * sunk(y) * (y === neighbour ? 0.75 : 1)
        const high = light * sunk(y + 1)
        blocks.face(skin, [[x + ax, y, z + az], [x + bx, y, z + bz], [x + bx, y + 1, z + bz], [x + ax, y + 1, z + az]], [low, low, high, high])
      }
    }
    if (h < 1) blocks.face('water', [[x, WATER, z + 1], [x + 1, WATER, z + 1], [x + 1, WATER, z], [x, WATER, z]], [1, 1, 1, 1])
    if (top !== 'grassTop' || (x < 0 && x > SHOPFRONT - 11)) continue
    if (random.chance(0.09)) blocks.plant('blades', x, h, z)
    else if (random.chance(0.008)) blocks.plant(random.pick(['poppy', 'dandelion']), x, h, z)
    else if (random.chance(x < 0 ? 0.006 : 0.012)) plantTree(blocks, random, x, h, z)
  }

  for (let z = FAR; z < NEAR; z++) {
    for (let x = SHOPFRONT + 1; x <= RAILING; x++) blocks.set(x, DECK - 1, z, 'oak')
    if (z % 7 === 0) for (let y = -4; y < DECK - 1; y++) for (const x of [SHOPFRONT + 1, RAILING]) blocks.set(x, y, z, 'oakLog')
    blocks.piece('oak', [RAILING + 0.375, DECK, z + 0.375], [RAILING + 0.625, DECK + 1, z + 0.625])
    for (const y of [0.375, 0.75]) blocks.piece('oak', [RAILING + 0.44, DECK + y, z - 0.375], [RAILING + 0.56, DECK + y + 0.19, z + 0.375])
  }
  for (const shop of planShops(FAR, NEAR)) buildShop(blocks, shop, SHOPFRONT, DECK)
  return blocks.build()
}

const buildSky = () => {
  const group = new Group()
  const dome = new SphereGeometry(500, 24, 16)
  const colours: number[] = []
  const [low, high] = [new Color(FOG), new Color('#78a7ff')]
  const heights = dome.getAttribute('position')
  for (let i = 0; i < heights.count; i++) colours.push(...low.clone().lerp(high, MathUtils.smoothstep(heights.getY(i) / 500, 0.02, 0.35)).toArray())
  dome.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3))
  group.add(new Mesh(dome, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false })))

  const sun = new Mesh(new PlaneGeometry(46, 46), new MeshBasicMaterial({ color: '#fffbe0', fog: false }))
  sun.position.set(130, 300, -300)
  sun.lookAt(0, 0, 0)
  group.add(sun)

  const cover = noise(31)
  const cloud = new MeshBasicMaterial({ color: 'white', transparent: true, opacity: 0.82, fog: false })
  for (let i = -20; i < 20; i++) for (let j = -34; j < 4; j++) {
    if (cover(i / 2.6, j / 2.6) < 0.63) continue
    const puff = new Mesh(new BoxGeometry(12, 4, 12), cloud)
    puff.position.set(i * 12, 74, j * 12)
    group.add(puff)
  }
  return group
}

const MIDDLE = 0
const START = -122
const SPEED = 6.2

export const boardwalk: DreamScene = {
  name: 'boardwalk',
  shot: { feet: [MIDDLE + 0.4, DECK, 8], yaw: -3, pitch: -3, fov: 72 },
  picturedAt: 19.88,
  ending: 'cut',
  async load() {
    const scene = new Scene()
    scene.fog = new Fog(FOG, 80, 188)
    scene.add(buildLand(), buildSky())
    const pig = pigman()
    pig.body.position.set(MIDDLE, DECK, START)
    scene.add(pig.body)

    const [length, centre] = [NEAR - FAR, (NEAR + FAR) / 2]
    const solids: Solid[] = [
      { centre: [0, DECK - 0.5, centre], size: [12, 1, length] },
      { centre: [SHOPFRONT + 0.5, DECK + 2, centre], size: [1, 4, length] },
      { centre: [RAILING + 0.5, DECK + 1, centre], size: [0.25, 2, length] },
      { centre: [0, DECK + 1, NEAR], size: [12, 2, 0.5] },
      { centre: [0, DECK + 1, FAR], size: [12, 2, 0.5] },
    ]
    return {
      scene,
      solids,
      look: { film: 'none' },
      update(seconds, player) {
        const gap = player.feet.clone().sub(pig.body.position).setY(0)
        if (gap.length() < 0.75) return 'leaving'
        pig.body.position.addScaledVector(gap.normalize(), SPEED * seconds)
        pig.body.rotation.y = Math.atan2(gap.x, gap.z)
        pig.run(seconds)
        return 'staying'
      },
    }
  },
}
