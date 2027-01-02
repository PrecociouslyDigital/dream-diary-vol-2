import { Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PointLight, SphereGeometry, SpotLight, Vector3, type Object3D } from 'three'
import { material, model } from '../../engine/assets.ts'
import type { Metres } from '../../engine/dream.ts'
import { Batch, block, cable, glow, scatter, sift } from '../../engine/kit.ts'
import { place } from '../../engine/layout.ts'
import { ROOM, TABLE } from './bar-plan.ts'

const { left, right, back, front, ceiling } = ROOM
const [wide, deep] = [right - left, front - back]
const [middle, centre] = [(left + right) / 2, (front + back) / 2]
const RAIL = 1.15
/** How far apart the booths are, back to back. */
const PITCH = 2.16

const buildShell = async (): Promise<Object3D> => {
  const [floor, panel, plaster, tile, trim] = await Promise.all([
    material('hallFloor', { color: '#7d6a5c', roughness: 0.55 }), material('cedarPanel', { color: '#8a5a3a', roughness: 0.6 }), material('plaster', { color: '#5a2420', roughness: 0.85 }),
    material('ceilingTile', { color: '#6b5f50' }), material('hallTable', { color: '#3a2418', roughness: 0.5 }),
  ])
  const shell = new Batch()
  shell.add(floor, block(wide, 0.1, deep), { at: [middle, -0.05, centre] })
  shell.add(tile, block(wide, 0.1, deep), { at: [middle, ceiling + 0.05, centre] })
  const wall = (long: number, at: readonly [number, number], turn: number) => {
    const [x, z] = at
    shell.add(panel, block(long, RAIL, 0.1), { at: [x, RAIL / 2, z], turn: [0, turn, 0] })
    shell.add(plaster, block(long, ceiling - RAIL, 0.1), { at: [x, (ceiling + RAIL) / 2, z], turn: [0, turn, 0] })
    shell.add(trim, block(long, 0.07, 0.15), { at: [x, RAIL, z], turn: [0, turn, 0] })
    shell.add(trim, block(long, 0.12, 0.13), { at: [x, 0.06, z], turn: [0, turn, 0] })
  }
  wall(wide, [middle, back - 0.05], 0)
  wall(wide, [middle, front + 0.05], 0)
  wall(deep, [left - 0.05, centre], 90)
  wall(deep, [right + 0.05, centre], 90)
  return shell.build()
}

const buildBooths = async () => {
  const booth = await model('booth')
  booth.rotation.y = Math.PI / 2
  booth.updateMatrixWorld(true)
  booth.traverse(part => {
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
    // A shiny tabletop would throw the lamp back in the player's eyes as they write.
    part.material = Object.assign(part.material.clone(), part.material.name === 'Table' ? { color: new Color('#7d5334'), roughness: 0.82, roughnessMap: null, metalness: 0, metalnessMap: null } : { roughness: 0.6 })
  })
  return scatter(booth, [0, -PITCH, -PITCH * 2, PITCH].map(z => ({ at: [0, 0, z] as const })))
}

/** A stained-glass shade off a table lamp, hung over the table. */
const buildShade = async () => {
  const shade = glow(sift(await model('stainedLamp'), ({ y }) => y > 0.29), 1.5)
  const hung = new Group()
  const cord = new Mesh(new CylinderGeometry(0.004, 0.004, 1, 6), new MeshStandardMaterial({ color: '#1a1512' }))
  cord.position.y = 1.08
  const bulb = new Mesh(new CylinderGeometry(0.03, 0.03, 0.05, 12), new MeshStandardMaterial({ color: 'black', emissive: '#ffdca0', emissiveIntensity: 12 }))
  bulb.position.y = 0.42
  hung.add(shade, cord, bulb)
  return hung
}

/** Lights the glass tubes of a neon sign. Whatever isn't glass stays dark. */
const lightTubes = (sign: Object3D): Object3D => {
  sign.traverse(part => {
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
    const { transparent, emissiveMap, map, color } = part.material
    part.material = transparent
      ? new MeshStandardMaterial({ color: 'black', emissive: emissiveMap ?? map ? 'white' : color, emissiveMap: emissiveMap ?? map, emissiveIntensity: 2.6 })
      : new MeshStandardMaterial({ color: '#15151a', roughness: 0.6 })
  })
  return sign
}

/** Strings of coloured Christmas bulbs along the walls. */
const buildBulbs = () => {
  const string = new Group()
  const colours = ['#ff3a2a', '#ffb02a', '#3aff6a', '#3a7aff', '#ff4ad0'].map(colour => new MeshStandardMaterial({ color: 'black', emissive: colour, emissiveIntensity: 3 }))
  const flex = new MeshStandardMaterial({ color: '#10201a', roughness: 0.8 })
  const glass = new SphereGeometry(0.014, 8, 6).scale(1, 1.5, 1)
  const hang = (from: Metres, to: Metres, sag: number, count: number) => {
    string.add(new Mesh(cable(from, to, sag, 0.003), flex))
    for (let i = 0; i < count; i++) {
      const share = (i + 0.5) / count
      const bulb = new Mesh(glass, colours[i % colours.length])
      bulb.position.set(...from).lerp(new Vector3(...to), share)
      bulb.position.y -= 4 * sag * share * (1 - share) + 0.022
      string.add(bulb)
    }
  }
  const [along, high] = [left + 0.03, ceiling - 0.22]
  for (let z = front - 1; z > back; z -= 1.9) hang([along, high, z], [along, high, Math.max(back + 0.03, z - 1.9)], 0.14, 9)
  for (let x = left; x < 1.9; x += 1.4) hang([x, high, back + 0.03], [x + 1.4, high, back + 0.03], 0.12, 7)
  return string
}

const LAMP_AT = 1.3
/** Where the neon palm tree hangs, over the jukebox. */
export const PALM_AT = new Vector3(0.95, 1.66, back + 0.06)

/** The bar around the booth, with its lights. */
export const buildBar = async () => {
  const [shell, booths, shade, counter, palm, jukebox, pool, dartboard, mug, hers, bottles, ashtray] = await Promise.all([
    buildShell(), buildBooths(), buildShade(), model('backBar'), model('neonPalm'), model('jukebox'), model('poolTable'), model('dartboard'), model('beerMug'), model('beerMug'), model('beerBottles'), model('ashtray'),
  ])
  const group = new Group()
  shade.position.set(0, LAMP_AT, -0.02)
  counter.traverse(part => { part.castShadow = part.receiveShadow = false })
  group.add(
    shell, booths, shade, buildBulbs(),
    place('bar counter', counter, { at: [3.9, 0.006, back + 1.4] }),
    place('bar palm', lightTubes(palm), { at: PALM_AT.toArray() }),
    place('bar jukebox', glow(jukebox, 0.55), { at: [0.98, 0, back + 0.32] }),
    place('bar pool table', pool, { at: [4.1, 0, -2.3], turn: [0, 90, 0] }),
    place('bar dartboard', dartboard, { at: [right - 0.04, 1.5, -3.6], turn: [0, -90, 0] }),
    place('bar your beer', mug, { at: [0.4, TABLE.top, 0.02], turn: [0, 150, 0] }),
    place('bar her beer', hers, { at: [-0.3, TABLE.top, -0.16], turn: [0, 20, 0] }),
    place('bar empties', bottles, { at: [-0.5, TABLE.top, -0.05], turn: [0, 70, 0] }),
    place('bar ashtray', ashtray, { at: [0.5, TABLE.top, -0.22], turn: [0, 20, 0] }),
  )

  const lamp = new SpotLight('#ffdcb4', 5.5, 5, 1, 0.45, 1.6)
  lamp.position.set(0, LAMP_AT + 0.42, -0.02)
  lamp.target.position.set(0, 0, -0.02)
  lamp.castShadow = true
  // Fine enough for the shadow of a crayon.
  lamp.shadow.mapSize.setScalar(4096)
  lamp.shadow.bias = -0.0002
  lamp.shadow.normalBias = 0.003
  lamp.shadow.radius = 1.5
  lamp.shadow.camera.near = 0.12
  const point = (colour: string | Color, strength: number, reach: number, [x, y, z]: readonly [number, number, number]) => {
    const light = new PointLight(colour, strength, reach, 1.8)
    light.position.set(x, y, z)
    return light
  }
  group.add(
    lamp, lamp.target,
    point('#ffc48a', 1, 4, [0, 1.95, -0.02]), point('#ff7a50', 1.1, 4, [-0.3, 2.2, -1.9]),
    point('#58ff9a', 1.1, 5, [0.95, 2.2, back + 0.5]), point('#7ab8ff', 2.2, 5, [0.98, 0.9, back + 0.9]),
    point('#ffcf90', 6.5, 6.5, [3.8, 2.2, back + 1.7]),
    point('#fff0c8', 5, 4, [4.1, 1.9, -2.3]),
  )
  return group
}
