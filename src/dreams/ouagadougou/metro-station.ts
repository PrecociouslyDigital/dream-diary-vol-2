import { Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, TorusGeometry, Vector3, type Object3D, type Texture } from 'three'
import { material, model } from '../../engine/assets.ts'
import { scatter, type Placement } from '../../engine/kit.ts'
import { patchOne } from '../../engine/light.ts'
import { Painted } from '../../engine/painted.ts'
import { bays, BAY, benches, STATION, TO_MALL } from './metro-plan.ts'
import { layMosaic, MOSAIC_SHAPE, type MosaicName } from './mosaic.ts'
import { LOWER, STAIRS } from './stairwell.ts'

const { left, right, edge, back, far, springing, crown } = STATION
const MIDDLE = (far + back) / 2
const HALF = (back - far) / 2
const TRENCH = -1.25
type Corner = readonly [number, number, number]

/** Long lamps hidden behind the ledge on each side, which wash up over the vault. */
const LAMPS = [far + 0.45, back - 0.45].map(z => ({ y: springing + 0.2, z }))
/** Ring lamps down the middle of the platform. */
const RINGS = bays.map(x => new Vector3(x, 4.5, 3.6))
const WHITE = new Color('#ffffff')

const lightAt = (at: Vector3, out: Vector3): Color => {
  const colour = new Color(0.3, 0.31, 0.32).multiplyScalar(1 + 0.3 * out.y)
  for (const { y, z } of LAMPS) {
    const [dy, dz] = [y - at.y, z - at.z]
    // The ledge keeps the lamp off everything below it.
    if (dy > -0.05) continue
    const away = Math.hypot(dy, dz)
    colour.add(new Color(1, 0.95, 0.87).multiplyScalar(1.5 * Math.max(0, (dy * out.y + dz * out.z) / away * 0.8 + 0.2) / (away + 0.6)))
  }
  for (const ring of RINGS) {
    const way = ring.clone().sub(at)
    const away = way.length()
    colour.add(new Color(1, 0.95, 0.86).multiplyScalar(5.2 * Math.max(0, way.dot(out) / away * 0.85 + 0.15) / (away ** 2 + 2)))
  }
  return colour
}

/** A spot on the vault. `t` runs from one side to the other. */
const onVault = (t: number, sink: number): readonly [y: number, z: number] => {
  const angle = Math.PI * (1 - t)
  return [springing + Math.sin(angle) * (crown - springing + sink), MIDDLE + Math.cos(angle) * (HALF + sink)]
}

/** Deep square wells in the vault, each lit from inside. */
const buildVault = (painted: Painted, concrete: MeshBasicMaterial, glowing: MeshBasicMaterial, grey: Color) => {
  const [WIDE, WELLS, RIB, DEEP] = [2, 9, 0.13, 0.5]
  for (let x = left; x < right; x += WIDE) for (let i = 0; i < WELLS; i++) {
    const corner = (u: number, v: number, sink: number): Corner => { const [y, z] = onVault((i + v) / WELLS, sink); return [x + u * WIDE, y, z] }
    const square = (inset: number, sink: number) => [corner(inset, inset, sink), corner(1 - inset, inset, sink), corner(1 - inset, 1 - inset, sink), corner(inset, 1 - inset, sink)] as const
    const [outer, rim, well, lit] = [square(0, 0), square(RIB, 0), square(RIB + 0.05, DEEP), square(RIB + 0.19, DEEP - 0.1)]
    const [y, z] = onVault((i + 0.5) / WELLS, 0)
    const inwards: Corner = [0, 3 - y, MIDDLE - z]
    for (let side = 0; side < 4; side++) {
      const next = (side + 1) % 4
      painted.sheet(concrete, grey, [outer[side]!, outer[next]!, rim[next]!, rim[side]!], inwards, 1)
      const [a, b] = [rim[side]!, rim[next]!]
      const middle = corner(0.5, 0.5, 0)
      painted.sheet(concrete, new Color(grey).multiplyScalar(1.9), [a, b, well[next]!, well[side]!], [middle[0] - (a[0] + b[0]) / 2, middle[1] - (a[1] + b[1]) / 2, middle[2] - (a[2] + b[2]) / 2], 1)
    }
    painted.sheet(concrete, new Color(grey).multiplyScalar(2.6), [...well], inwards, 1)
    painted.sheet(glowing, WHITE, [...lit], inwards, 2)
  }
}

/** An end wall, with openings cut out of it. */
const buildEnd = (painted: Painted, surface: MeshBasicMaterial, tint: Color, x: number, facing: 1 | -1, holes: readonly { z: readonly [number, number]; y: readonly [number, number] }[]) => {
  const zs = [far - 1, back + 1, ...holes.flatMap(h => h.z)].sort((a, b) => a - b)
  const ys = [TRENCH, crown + 1, ...holes.flatMap(h => h.y)].sort((a, b) => a - b)
  for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const [z0, z1, y0, y1] = [zs[i]!, zs[i + 1]!, ys[j]!, ys[j + 1]!]
    if (z1 - z0 < 0.01 || y1 - y0 < 0.01 || holes.some(h => z0 >= h.z[0] && z1 <= h.z[1] && y0 >= h.y[0] && y1 <= h.y[1])) continue
    painted.sheet(surface, tint, [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]], [facing, 0, 0], 0.6)
  }
}

/** The tunnel the train comes out of, which is long enough to hide the start. */
const TUNNEL = { near: 0.75, far: -4.75, roof: 3.2, long: 150, every: 12 } as const
const tunnelLight = (at: Vector3, out: Vector3): Color => {
  const colour = new Color(0.03, 0.035, 0.045)
  for (const z of [TUNNEL.near - 0.12, TUNNEL.far + 0.12]) for (const x of [-12, 0, 12]) {
    const way = new Vector3(x + 6, 2.3, z).sub(at)
    const away = way.length()
    colour.add(new Color(1, 0.85, 0.62).multiplyScalar(1.1 * Math.max(0, way.dot(out) / away * 0.7 + 0.3) / (away ** 2 + 0.25)))
  }
  return colour
}
const buildTunnel = (concrete: MeshBasicMaterial, plain: MeshBasicMaterial): Group => {
  const painted = new Painted(tunnelLight)
  const grey = new Color('#98a2aa')
  const [x0, x1] = [0, TUNNEL.every]
  const { near, far: away, roof } = TUNNEL
  for (const [z, facing] of [[near, -1], [away, 1]] as const) {
    painted.sheet(concrete, grey, [[x0, TRENCH, z], [x1, TRENCH, z], [x1, roof, z], [x0, roof, z]], [0, 0, facing], 0.5)
    for (const y of [0.4, 0.62, 0.84]) painted.sheet(concrete, new Color('#26282a'), [[x0, y, z + facing * 0.07], [x1, y, z + facing * 0.07], [x1, y + 0.07, z + facing * 0.07], [x0, y + 0.07, z + facing * 0.07]], [0, 0, facing], 0.6)
    painted.sheet(plain, new Color(60, 50, 36), [[5.6, 2.24, z + facing * 0.1], [6.4, 2.24, z + facing * 0.1], [6.4, 2.36, z + facing * 0.1], [5.6, 2.36, z + facing * 0.1]], [0, 0, facing], 2)
    // A rib in the wall every few metres shows how fast the train is going.
    for (const x of [0, 4, 8]) painted.sheet(concrete, new Color('#66707a'), [[x, TRENCH, z + facing * 0.16], [x + 0.35, TRENCH, z + facing * 0.16], [x + 0.35, roof, z + facing * 0.16], [x, roof, z + facing * 0.16]], [0, 0, facing], 0.5)
  }
  painted.sheet(concrete, grey, [[x0, roof, away], [x1, roof, away], [x1, roof, near], [x0, roof, near]], [0, -1, 0], 0.6)
  painted.sheet(concrete, new Color('#4a4844'), [[x0, TRENCH, away], [x1, TRENCH, away], [x1, TRENCH, near], [x0, TRENCH, near]], [0, 1, 0], 0.8)
  const piece = painted.build()
  const tunnel = new Group()
  for (let x = left - TUNNEL.every; x > left - TUNNEL.long; x -= TUNNEL.every) {
    const copy = piece.clone()
    copy.position.x = x
    tunnel.add(copy)
  }
  return tunnel
}

/** A material that ignores the scene's lights, like the rest of the painted pieces, but that `polish` can still work on. */
const selfLit = (map: Texture | null): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ color: 'black', emissive: 'white', emissiveMap: map, vertexColors: true, side: DoubleSide })
  patchOne(material, 'self lit', shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;') })
  return material
}

const TIME = { hour: 11, minute: 0 } as const
/** A big plain clock. */
const buildClock = (plain: MeshBasicMaterial): Group => {
  const clock = new Group()
  const R = 0.62
  const add = (shape: CylinderGeometry | TorusGeometry, colour: Color, z: number, turn = 0) => {
    const part = new Mesh(shape, new MeshBasicMaterial({ color: colour }))
    part.position.z = z
    part.rotation.z = turn
    clock.add(part)
    return part
  }
  add(new CylinderGeometry(R, R, 0.1, 48).rotateX(Math.PI / 2), new Color('#efe6d2').multiplyScalar(1.25), 0)
  add(new TorusGeometry(R, 0.05, 12, 64), new Color('#9a7440'), 0.05)
  const mark = (angle: number, from: number, to: number, wide: number, colour: Color) => {
    const painted = new Painted(() => new Color(1, 1, 1))
    painted.sheet(plain, colour, [[-wide / 2, from, 0], [wide / 2, from, 0], [wide / 2, to, 0], [-wide / 2, to, 0]], [0, 0, 1], 5)
    const hand = painted.build()
    hand.rotation.z = -angle
    hand.position.z = 0.056
    clock.add(hand)
  }
  for (let i = 0; i < 12; i++) mark(i / 12 * Math.PI * 2, R * (i % 3 === 0 ? 0.74 : 0.82), R * 0.92, i % 3 === 0 ? 0.05 : 0.025, new Color('#2a2622'))
  mark((TIME.hour + TIME.minute / 60) / 12 * Math.PI * 2, -0.08, R * 0.5, 0.05, new Color('#2a2622'))
  mark(TIME.minute / 60 * Math.PI * 2, -0.1, R * 0.78, 0.032, new Color('#8e2a24'))
  return clock
}

/** The station and its tunnel, with the light painted on, so that they can slide past the train. `floor` is the marble, for `polish`. */
export const buildStation = async (): Promise<{ station: Object3D; floor: [Mesh, ...Mesh[]] }> => {
  const [rough, pale, dark, rings] = await Promise.all([material('concrete'), material('marble'), material('blackMarble'), model('ringLamp')])
  const unlit = (map: Texture | null) => new MeshBasicMaterial({ map, vertexColors: true, side: DoubleSide })
  const [concrete, marble, black, plain] = [unlit(rough.map), unlit(pale.map), unlit(dark.map), unlit(null)]
  const glowing = new MeshBasicMaterial({ color: new Color(1.25, 1.1, 0.88), side: DoubleSide })
  const painted = new Painted(lightAt)
  const grey = new Color('#bccadf').multiplyScalar(1.15)
  const [brass, red] = [new Color('#a8823f'), new Color('#7c2420')]
  buildVault(painted, concrete, glowing, grey)
  const flat = (surface: MeshBasicMaterial | MeshStandardMaterial, tint: Color, [x0, x1]: readonly [number, number], [z0, z1]: readonly [number, number], y: number, every = 0.6, into = painted) => into.sheet(surface, tint, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, 1, 0], every)
  const upright = (surface: MeshBasicMaterial, tint: Color, [x0, x1]: readonly [number, number], [y0, y1]: readonly [number, number], z: number, facing: 1 | -1, every = 0.5) => painted.sheet(surface, tint, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, facing], every)
  const long = [left, right] as const

  // The platform: slabs of white marble in a black border, with a strip of red and studs along the edge.
  const laid = new Painted(lightAt)
  const [shiny, shinyBlack] = [selfLit(pale.map), selfLit(dark.map)]
  const SLAB = 1.6
  for (let x = left; x < right - 0.1; x += SLAB) for (let i = 0; i < 3; i++) {
    const z = 1.2 + i * SLAB
    const shade = 0.84 + 0.14 * ((Math.round(x / SLAB) * 7 + i * 5) % 4) / 3
    flat(shiny, new Color(shade, shade, shade), [x + 0.005, x + SLAB - 0.005], [z + 0.005, z + SLAB - 0.005], 0, 0.8, laid)
  }
  flat(shinyBlack, WHITE, long, [edge + 0.62, 1.2], 0, 0.6, laid)
  flat(shinyBlack, WHITE, long, [6, back], 0, 0.6, laid)
  flat(shinyBlack, WHITE, long, [1.2, 6], -0.004, 1, laid)
  flat(plain, brass, long, [1.19, 1.215], 0.002, 1)
  flat(plain, brass, long, [5.985, 6.01], 0.002, 1)
  flat(plain, red, long, [edge + 0.3, edge + 0.62], 0)
  flat(concrete, new Color('#e6e6e2'), long, [edge, edge + 0.3], 0)
  for (let x = left + 0.3; x < right; x += 0.3) for (const z of [edge + 0.38, edge + 0.54]) flat(plain, new Color('#d9b36a'), [x - 0.022, x + 0.022], [z - 0.022, z + 0.022], 0.006, 1)
  upright(concrete, grey, long, [TRENCH, 0], edge, -1)

  // The track.
  flat(concrete, new Color('#4c4c4a'), long, [far, edge], TRENCH)
  for (const z of [STATION.track - 0.72, STATION.track + 0.72]) { flat(plain, new Color('#8d8c88'), long, [z - 0.035, z + 0.035], TRENCH + 0.2, 1); upright(plain, new Color('#3f3a36'), long, [TRENCH, TRENCH + 0.2], z + 0.035, 1, 1) }
  for (let x = left; x < right; x += 0.75) flat(concrete, new Color('#73726c'), [x, x + 0.26], [STATION.track - 1.2, STATION.track + 1.2], TRENCH + 0.05, 1)

  // Both walls: a dark base, white marble, brass lines, and a mosaic in each bay between flat pillars.
  const mosaics = (['arch', 'docks', 'harvest'] as const satisfies readonly MosaicName[]).map(name => unlit(layMosaic(name)))
  const scene = new Group()
  for (const [z, facing] of [[far, 1], [back, -1]] as const) {
    const ledge = z + facing * 0.7
    upright(black, WHITE, long, [facing > 0 ? TRENCH : 0, 0.5], z, facing)
    upright(marble, new Color('#eef0f2'), long, [0.5, springing], z, facing)
    upright(plain, brass, long, [0.5, 0.53], z + facing * 0.01, facing, 1)
    upright(concrete, grey, long, [springing - 0.2, springing + 0.16], ledge, facing)
    upright(plain, brass, long, [springing - 0.2, springing - 0.16], ledge + facing * 0.005, facing, 1)
    painted.sheet(concrete, grey, [[left, springing - 0.2, z], [right, springing - 0.2, z], [right, springing - 0.2, ledge], [left, springing - 0.2, ledge]], [0, -1, 0], 0.6)
    flat(plain, new Color(4, 3.7, 3.2), long, [Math.min(z, ledge) + 0.2, Math.max(z, ledge) - 0.2], springing + 0.1, 2)
    for (let x = left; x <= right + 0.1; x += BAY) {
      upright(black, WHITE, [x - 0.4, x + 0.4], [0.5, springing - 0.2], z + facing * 0.12, facing)
      for (const side of [-0.4, 0.4]) painted.sheet(black, WHITE, [[x + side, 0.5, z], [x + side, 0.5, z + facing * 0.12], [x + side, springing - 0.2, z + facing * 0.12], [x + side, springing - 0.2, z]], [Math.sign(side), 0, 0], 1)
      for (const side of [-0.3, 0.3]) upright(plain, brass, [x + side - 0.012, x + side + 0.012], [0.5, springing - 0.2], z + facing * 0.126, facing, 1)
    }
    bays.forEach((x, i) => {
      const wide = 5.9
      const [y0, y1] = [0.85, 0.85 + wide * MOSAIC_SHAPE]
      // Seen from the front, a mosaic reads from left to right on both walls.
      const [l, r] = [x - facing * wide / 2, x + facing * wide / 2]
      const panel = new Painted((at, out) => lightAt(at, out).multiplyScalar(1.15))
      panel.sheet(mosaics[i % 3]!, WHITE, [[l, y0, z + facing * 0.03], [r, y0, z + facing * 0.03], [r, y1, z + facing * 0.03], [l, y1, z + facing * 0.03]], [0, 0, facing], 0.5)
      const laidPanel = panel.build()
      // The picture fills the panel once.
      for (const part of laidPanel.children) if (part instanceof Mesh) {
        const [position, uv] = [part.geometry.getAttribute('position'), part.geometry.getAttribute('uv')]
        for (let n = 0; n < position.count; n++) uv.setXY(n, (position.getX(n) - l) / (r - l), (position.getY(n) - y0) / (y1 - y0))
      }
      scene.add(laidPanel)
      for (const y of [y0 - 0.05, y1]) upright(plain, brass, [x - wide / 2 - 0.05, x + wide / 2 + 0.05], [y, y + 0.05], z + facing * 0.04, facing, 1)
      for (const side of [-wide / 2 - 0.05, wide / 2]) upright(plain, brass, [x + side, x + side + 0.05], [y0, y1], z + facing * 0.04, facing, 1)
    })
  }

  // The ends. The stairs have a red marble surround with a clock over it.
  const stairs = TO_MALL.at[2] + LOWER
  const [s0, s1] = [stairs - STAIRS.wide / 2, stairs + STAIRS.wide / 2]
  buildEnd(painted, marble, new Color('#e4e8ec'), right, -1, [{ z: [s0, s1], y: [0, STAIRS.head] }, { z: [TUNNEL.far, TUNNEL.near - 1.2], y: [TRENCH, 3.2] }])
  buildEnd(painted, marble, new Color('#e4e8ec'), left, 1, [{ z: [TUNNEL.far, TUNNEL.near], y: [TRENCH, TUNNEL.roof] }])
  const surround = (z0: number, z1: number, y0: number, y1: number, tint: Color, out: number) => painted.sheet(tint === WHITE ? black : plain, tint, [[right - out, y0, z0], [right - out, y0, z1], [right - out, y1, z1], [right - out, y1, z0]], [-1, 0, 0], 0.4)
  for (const [z0, z1, y0, y1] of [[s0 - 0.45, s0, 0, STAIRS.head], [s1, s1 + 0.45, 0, STAIRS.head], [s0 - 0.45, s1 + 0.45, STAIRS.head, STAIRS.head + 0.45]] as const) surround(z0, z1, y0, y1, red, 0.05)
  for (const [z0, z1, y0, y1] of [[s0 - 0.49, s0 - 0.45, 0, STAIRS.head + 0.49], [s1 + 0.45, s1 + 0.49, 0, STAIRS.head + 0.49], [s0 - 0.45, s1 + 0.45, STAIRS.head + 0.45, STAIRS.head + 0.49]] as const) surround(z0, z1, y0, y1, brass, 0.055)
  const clock = buildClock(plain)
  clock.position.set(right - 0.08, STAIRS.head + 1.5, stairs)
  clock.rotation.y = -Math.PI / 2
  // The tunnel ahead is dark.
  painted.sheet(plain, new Color('#08080a'), [[right + 0.2, TRENCH, TUNNEL.far], [right + 0.2, TRENCH, TUNNEL.near], [right + 0.2, 3.4, TUNNEL.near], [right + 0.2, 3.4, TUNNEL.far]], [-1, 0, 0], 3)

  const block = (surface: MeshBasicMaterial, tint: Color, [x, y, z]: Corner, [w, h, d]: Corner) => {
    const [l, r, n, f] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2]
    upright(surface, tint, [l, r], [y, y + h], n, -1); upright(surface, tint, [l, r], [y, y + h], f, 1)
    for (const [side, facing] of [[l, -1], [r, 1]] as const) painted.sheet(surface, tint, [[side, y, n], [side, y, f], [side, y + h, f], [side, y + h, n]], [facing, 0, 0])
    flat(surface, tint, [l, r], [n, f], y + h)
  }
  for (const [x, z] of benches) { for (const side of [-0.95, 0.95]) block(black, WHITE, [x + side, 0, z], [0.3, 0.36, 0.46]); block(marble, WHITE, [x, 0.36, z], [2.6, 0.09, 0.56]) }

  rings.traverse(part => {
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
    const isLamp = part.material.name === 'Material_47'
    part.material = new MeshBasicMaterial({ color: isLamp ? new Color(5, 4.5, 3.7) : new Color('#8a6a38') })
  })
  const hung = scatter(rings, RINGS.map(({ x, y, z }, i): Placement => ({ at: [x, y - 0.3, z], turn: [0, i * 50, 0], scale: 1.25 })))
  for (const { x, y, z } of RINGS) block(plain, new Color('#6a5230'), [x, y + 1.6, z], [0.03, onVault((z - far) / (back - far), 0)[0] - y, 0.03])
  const floor: Mesh[] = []
  const slabs = laid.build()
  slabs.traverse(part => { if (part instanceof Mesh) floor.push(part) })
  scene.add(painted.build(), slabs, clock, hung, buildTunnel(concrete, plain))
  return { station: scene, floor: floor as [Mesh, ...Mesh[]] }
}
