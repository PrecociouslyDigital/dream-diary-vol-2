import {
  BackSide, BoxGeometry, BufferAttribute, Color, DoubleSide, Fog, Group, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, SphereGeometry,
  type Texture,
} from 'three'
import type { Metres } from '../../engine/dream.ts'
import { sceneWith } from '../../engine/scene.ts'
import { dice } from '../../engine/kit.ts'
import { rest } from '../../engine/pace.ts'
import type { Gait } from '../../engine/player.ts'
import { Blocks, texture, type Skin } from './blocks.ts'
import { buildHand, buildOutline, lookAtBlock, type Box } from './hands.ts'
import { explored, isTimeForHim, nextHunt, type Hunt } from './hunt.ts'
import { pigman } from './pigman.ts'
import { buildShop, DEPTH } from './shops.ts'
import { play } from './sounds.ts'
import { awningAt, DECK, doors, fencePosts, isFence, isShopWall, planSolids, RAILING, SHOPFRONT, shops, type Door } from './village.ts'

const [LEFT, RIGHT] = [-90, 130]
const WATER = 0.875
const SKY = '#b9d2ff'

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

const { near: NEAR, far: FAR, y: FLOOR } = DECK
/** The sea and land carry on past the ends of the deck, for as far as the fog lets you see. */
const LAND = { far: FAR - 70, near: NEAR + 115 }

const layBlocks = async (): Promise<Blocks> => {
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

  for (let x = LEFT; x < RIGHT; x++) for (let z = LAND.far; z < LAND.near; z++) {
    if (z === LAND.far) await rest()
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
    for (let x = SHOPFRONT - DEPTH; x <= RAILING; x++) blocks.set(x, FLOOR - 1, z, 'oak')
    if (z % 7 === 0) for (let y = -4; y < FLOOR - 1; y++) blocks.set(RAILING, y, z, 'oakLog')
  }
  for (const { x, z } of fencePosts) {
    blocks.piece('oak', [x + 0.375, FLOOR, z + 0.375], [x + 0.625, FLOOR + 1, z + 0.625])
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      const beside = { x: x + dx, z: z + dz }
      // Each rail between two posts is drawn once. A rail to a shop wall stops at the wall.
      const reach = isFence(beside) && dx + dz > 0 ? 1 : isShopWall(beside) ? 0.5 : 0
      if (reach === 0) continue
      const [near, far] = [Math.min(0, (dx + dz) * reach), Math.max(0, (dx + dz) * reach)]
      for (const y of [0.375, 0.75]) blocks.piece('oak',
        dx === 0 ? [x + 0.44, FLOOR + y, z + 0.5 + near] : [x + 0.5 + near, FLOOR + y, z + 0.44],
        dx === 0 ? [x + 0.56, FLOOR + y + 0.19, z + 0.5 + far] : [x + 0.5 + far, FLOOR + y + 0.19, z + 0.56])
    }
  }
  for (const shop of shops) buildShop(blocks, shop, SHOPFRONT, FLOOR)
  return blocks
}

const buildDoors = () => {
  const [top, bottom] = [texture('doorTop', 71), texture('doorBottom', 72)]
  const shades = [0.7, 0.7, 1, 0.5, 0.85, 0.85]
  const paint = (map: Texture) => shades.map(light => new MeshBasicMaterial({ map, color: new Color(light, light, light).convertSRGBToLinear(), alphaTest: 0.5, side: DoubleSide }))
  const [paints, half] = [[paint(bottom), paint(top)], new BoxGeometry(1, 1, 3 / 16)]
  // Hide the faces where the two halves touch. They show through the window.
  paints[0]![2]!.visible = paints[1]![3]!.visible = false
  const group = new Group()
  const hinges = doors.map(({ x, z }) => {
    const hinge = new Group()
    hinge.position.set(x + 1 - 3 / 32, FLOOR, z)
    paints.forEach((materials, y) => {
      const panel = new Mesh(half, materials)
      panel.position.set(0.5, y + 0.5, 0)
      // Slightly undersized, so the edges don't flicker against the surrounding blocks.
      panel.scale.set(0.996, 1, 0.99)
      hinge.add(panel)
    })
    group.add(hinge)
    return hinge
  })
  return {
    group,
    show() { doors.forEach(({ isOpen }, i) => { hinges[i]!.rotation.y = isOpen ? Math.PI : -Math.PI / 2 }) },
  }
}
const doorBox = ({ x, z, isOpen }: Door): Box => isOpen
  ? { from: [x, FLOOR, z], to: [x + 1, FLOOR + 2, z + 3 / 16] }
  : { from: [x + 13 / 16, FLOOR, z], to: [x + 1, FLOOR + 2, z + 1] }

const buildSky = () => {
  const group = new Group()
  const dome = new SphereGeometry(500, 24, 16)
  const colours: number[] = []
  const [low, high] = [new Color(SKY), new Color('#78a7ff')]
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

const HOME: Metres = [0.4, FLOOR, 8]
/** The fog's near and far distances. It closes in while you look around. */
const FOG_RANGE = { clear: [80, 188], thick: [20, 62] } as const
const SECONDS_PER_HIT = 0.2
const MINECRAFT: Gait = { walk: 4.317, run: 5.612, runBy: 'double tap', creep: { speed: 1.295, eyes: 1.27 }, leap: { speed: 8.4, gravity: -28 }, bob: 'blocky' }

export const boardwalk = sceneWith(['hit', 'use'], {
  gait: MINECRAFT,
  name: 'boardwalk',
  shot: { feet: HOME, yaw: -3, pitch: -3, fov: 72 },
  picturedAt: 0,
  closeUps: {
    chase: { shot: { feet: HOME, yaw: -3, pitch: -3, fov: 72 }, picturedAt: 75 },
    water: { shot: { feet: [1.6, FLOOR, 8], yaw: -75, pitch: -30, fov: 72 }, picturedAt: 1 },
    gap: { shot: { feet: [0.6, FLOOR, -7.6], yaw: 88, pitch: -6, fov: 72 }, picturedAt: 1 },
    end: { shot: { feet: [0.2, FLOOR, 99], yaw: 176, pitch: -4, fov: 72 }, picturedAt: 1 },
    awning: { shot: { feet: [-1, FLOOR, 2], yaw: 60, pitch: 20, fov: 72 }, picturedAt: 1 },
    door: { shot: { feet: [-1.3, FLOOR, 5], yaw: 75, pitch: -14, fov: 72 }, picturedAt: 1 },
  },
  async load() {
    const scene = new Scene()
    const fog = new Fog(SKY, ...FOG_RANGE.clear)
    scene.fog = fog
    const blocks = await layBlocks()
    const doorways = buildDoors()
    const outline = buildOutline()
    const hand = buildHand()
    const pig = pigman()
    scene.add(await blocks.build(), buildSky(), doorways.group, outline.lines, pig.body)

    const use = (door: Door) => {
      door.isOpen = !door.isOpen
      doorways.show()
      play(door.isOpen ? 'doorOpen' : 'doorClose', 0.5)
    }
    const doorAt = (x: number, y: number, z: number) => y >= FLOOR && y < FLOOR + 2 ? doors.find(d => d.x === x && d.z === z) : undefined
    const blockAt = (x: number, y: number, z: number): Box | undefined => {
      const door = doorAt(x, y, z)
      if (door) return doorBox(door)
      if (blocks.has(x, y, z)) return { from: [x, y, z], to: [x + 1, y + 1, z + 1] }
      const awning = awningAt(x, y, z)
      if (awning) return awning
      return y === FLOOR && isFence({ x, z }) ? { from: [x + 0.375, y, z + 0.375], to: [x + 0.625, y + 1, z + 0.625] } : undefined
    }

    return {
      scene,
      held: hand.scene,
      solids: planSolids(),
      gates: doors,
      look: { film: 'none' },
      begin() {
        let [time, stepped, sinceHit, farthest] = [0, 0, 1, 0]
        let hunt: Hunt = { kind: 'not here yet' }
        pig.body.visible = false
        for (const door of doors) door.isOpen = false
        doorways.show()
        return {
          update(seconds, player) {
            time += seconds
            const wandering = { time, metresAway: Math.max(farthest, Math.abs(player.feet.z - HOME[2])), metresWalked: player.metresWalked }
            farthest = wandering.metresAway
            const thickness = MathUtils.smoothstep(explored(wandering), 0.3, 1)
            fog.near = MathUtils.lerp(FOG_RANGE.clear[0], FOG_RANGE.thick[0], thickness)
            fog.far = MathUtils.lerp(FOG_RANGE.clear[1], FOG_RANGE.thick[1], thickness)

            const target = lookAtBlock(player.eye.position, player.looking, blockAt)
            outline.show(target)
            const aimedDoor = target && doorAt(...target.from.map(Math.floor) as [number, number, number])
            const [hits, uses] = [player.take('hit'), player.take('use')]
            if (hits + uses > 0) hand.swing()
            if (uses % 2 === 1 && aimedDoor) use(aimedDoor)
            sinceHit += seconds
            if (player.isDoing('hit') && target) {
              hand.swing()
              if (sinceHit > SECONDS_PER_HIT) {
                sinceHit = 0
                play('blockHit', 0.22)
              }
            }
            hand.update(seconds, player)
            if (player.steps !== stepped) {
              stepped = player.steps
              if (!player.isCreeping) play('woodStep', 0.1)
            }

            hunt = nextHunt(hunt, { seconds, time, home: HOME, player: player.feet, pig: pig.body.position, explored: isTimeForHim(wandering) })
            if (hunt.kind === 'not here yet') return 'staying'
            pig.body.visible = true
            if (hunt.opening) use(hunt.opening)
            pig.body.position.set(hunt.x, FLOOR, hunt.z)
            pig.body.rotation.y = hunt.facing
            pig.run(seconds, hunt.speed)
            return pig.body.position.distanceTo(player.feet) < 0.85 ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
})
