import { Color, DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3, type Object3D, type Texture } from 'three'
import { material, model } from '../../engine/assets.ts'
import { scatter, type Placement } from '../../engine/kit.ts'
import { patchOne } from '../../engine/light.ts'
import { Painted } from '../../engine/painted.ts'
import { buildName } from './line-map.ts'
import { bays, BAY, benches, STATION, TO_MALL } from './metro-plan.ts'
import { layMosaic, MOSAIC_SHAPE, type MosaicName } from './mosaic.ts'
import { frameArch, LOWER, spandrels, STAIRS } from './stairwell.ts'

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

/** The train runs through one tunnel and stops with its nose in the next. */
const TUNNEL = { near: 0.75, far: -4.75, roof: 3.3, springing: 1, ahead: 72, every: 12 } as const
/** How far from the train the tunnel is drawn, in metres. */
const IN_SIGHT = 84
/** Its outline, from the far side over the top to the near side. */
const BORE: readonly (readonly [z: number, y: number])[] = Array.from({ length: 17 }, (_, i) => {
  const [angle, { near, far, roof, springing }] = [Math.PI * (1 - i / 16), TUNNEL]
  // Rounder than a box and squarer than a circle.
  const squared = (n: number) => Math.sign(n) * Math.abs(n) ** 0.8
  return [(near + far) / 2 + squared(Math.cos(angle)) * (near - far) / 2, springing + squared(Math.sin(angle)) * (roof - springing)]
})
const tunnelLight = (at: Vector3, out: Vector3): Color => {
  const colour = new Color(0.065, 0.074, 0.09)
  for (const z of [TUNNEL.near - 0.12, TUNNEL.far + 0.12]) for (const x of [-12, 0, 12]) {
    const way = new Vector3(x + 6, 2.3, z).sub(at)
    const away = way.length()
    colour.add(new Color(1, 0.85, 0.62).multiplyScalar(2.6 * Math.max(0, way.dot(out) / away * 0.7 + 0.3) / (away ** 2 + 0.25)))
  }
  return colour
}
/** One length of tunnel, along +x. */
const buildTunnel = (concrete: MeshBasicMaterial, plain: MeshBasicMaterial): Group => {
  const painted = new Painted(tunnelLight)
  const grey = new Color('#98a2aa')
  const [x0, x1] = [0, TUNNEL.every]
  const { near, far: away, springing } = TUNNEL
  const middle = (near + away) / 2
  /** A band around the whole bore, set `thick` metres in from the wall. */
  const line = (tint: Color, from: number, to: number, thick: number) => {
    const inner = ([z, y]: readonly [number, number]) => [middle + (z - middle) * (1 - thick / 2.75), y > springing ? springing + (y - springing) * (1 - thick / 2.3) : y] as const
    const outline = [[away, TRENCH], ...BORE, [near, TRENCH]].map(spot => inner(spot as [number, number]))
    for (let i = 0; i + 1 < outline.length; i++) {
      const [[z0, y0], [z1, y1]] = [outline[i]!, outline[i + 1]!]
      painted.sheet(concrete, tint, [[from, y0, z0], [to, y0, z0], [to, y1, z1], [from, y1, z1]], [0, 0.8 - (y0 + y1) / 2, middle - (z0 + z1) / 2], 0.6)
    }
  }
  line(grey, x0, x1, 0)
  // A rib every few metres shows how fast the train is going.
  for (const x of [0, 4, 8]) {
    line(new Color('#6b757f'), x, x + 0.35, 0.16)
  }
  for (const [z, facing] of [[near, -1], [away, 1]] as const) {
    for (const y of [0.2, 0.42, 0.64]) painted.sheet(concrete, new Color('#26282a'), [[x0, y, z + facing * 0.07], [x1, y, z + facing * 0.07], [x1, y + 0.07, z + facing * 0.07], [x0, y + 0.07, z + facing * 0.07]], [0, 0, facing], 0.6)
    painted.sheet(plain, new Color(60, 50, 36), [[5.6, 1.9, z + facing * 0.34], [6.4, 1.9, z + facing * 0.34], [6.4, 2.02, z + facing * 0.4], [5.6, 2.02, z + facing * 0.4]], [0, 0, facing], 2)
  }
  painted.sheet(concrete, new Color('#4a4844'), [[x0, TRENCH, away], [x1, TRENCH, away], [x1, TRENCH, near], [x0, TRENCH, near]], [0, 1, 0], 0.8)
  for (const z of [STATION.track - 0.72, STATION.track + 0.72]) painted.sheet(plain, new Color('#8d8c88'), [[x0, TRENCH + 0.2, z - 0.035], [x1, TRENCH + 0.2, z - 0.035], [x1, TRENCH + 0.2, z + 0.035], [x0, TRENCH + 0.2, z + 0.035]], [0, 1, 0], 1)
  return painted.build()
}

/** A material that ignores the scene's lights, like the rest of the painted pieces, but that `polish` can still work on. */
const selfLit = (map: Texture | null): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ color: 'black', emissive: 'white', emissiveMap: map, vertexColors: true, side: DoubleSide })
  patchOne(material, 'self lit', shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;') })
  return material
}

/** The station and its tunnel, with the light painted on, so that they can slide past the train. `floor` is the marble, for `polish`. `tunnel` stays around the train, and `passBy` moves it for how far the train still has to go. */
export const buildStation = async (): Promise<{ station: Object3D; tunnel: Object3D; passBy(toGo: number): void; floor: [Mesh, ...Mesh[]] }> => {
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
  const tunnel = buildTunnel(concrete, plain)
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

  // The ends. The stairs have a red surround.
  for (const [x, facing] of [[left, 1], [right, -1]] as const) for (const [i, [z0, y0]] of BORE.slice(0, -1).entries()) {
    const [z1, y1] = BORE[i + 1]!
    painted.sheet(marble, new Color('#e4e8ec'), [[x, y0, z0], [x, y1, z1], [x, TUNNEL.roof, z1], [x, TUNNEL.roof, z0]], [facing, 0, 0], 0.6)
  }
  const stairs = TO_MALL.at[2] + LOWER
  const [s0, s1] = [stairs - STAIRS.wide / 2, stairs + STAIRS.wide / 2]
  for (const [a, b, c, d] of spandrels) painted.sheet(marble, new Color('#e4e8ec'), [[right, a[1], stairs + a[0]], [right, b[1], stairs + b[0]], [right, c[1], stairs + c[0]], [right, d[1], stairs + d[0]]], [-1, 0, 0], 0.6)
  buildEnd(painted, marble, new Color('#e4e8ec'), right, -1, [{ z: [s0, s1], y: [0, STAIRS.head] }, { z: [TUNNEL.far, TUNNEL.near], y: [TRENCH, TUNNEL.roof] }])
  buildEnd(painted, marble, new Color('#e4e8ec'), left, 1, [{ z: [TUNNEL.far, TUNNEL.near], y: [TRENCH, TUNNEL.roof] }])
  const frame = (surface: MeshBasicMaterial, tint: Color, gap: number, broad: number, out: number) => frameArch({
    gap, broad, out, put: (across, up, out) => [right - out, up, stairs + across],
    draw(corners, facing) {
      const middle = corners.reduce((sum, [, y, z]) => [sum[0] + y / 4, sum[1] + z / 4] as const, [0, 0] as readonly [number, number])
      const [y, z] = [STAIRS.head / 2 - middle[0], stairs - middle[1]]
      painted.sheet(surface, tint, corners, facing === 'out' ? [-1, 0, 0] : facing === 'in' ? [0, y, z] : [0, -y, -z], 0.4)
    },
  })
  frame(plain, red, 0, 0.45, 0.06)
  frame(plain, brass, 0.45, 0.04, 0.07)
  for (let x: number = right; x < right + TUNNEL.ahead; x += TUNNEL.every) {
    const copy = tunnel.clone()
    copy.position.x = x
    scene.add(copy)
  }
  // The far tunnel ends in black.
  painted.sheet(plain, new Color('#050506'), [[right + TUNNEL.ahead, TRENCH, TUNNEL.far], [right + TUNNEL.ahead, TRENCH, TUNNEL.near], [right + TUNNEL.ahead, 3.4, TUNNEL.near], [right + TUNNEL.ahead, 3.4, TUNNEL.far]], [-1, 0, 0], 3)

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
  const name = await buildName(0.3)
  for (const [z, facing] of [[far, 1], [back, -1]] as const) for (const x of bays) {
    const copy = name.clone()
    copy.position.set(x, springing - 0.01, z + facing * 0.71)
    copy.rotation.y = facing > 0 ? 0 : Math.PI
    scene.add(copy)
  }
  // The same few lengths of tunnel go by over and over, as far as the station's wall.
  const lengths = Array.from({ length: Math.ceil(IN_SIGHT * 2 / TUNNEL.every) }, () => tunnel.clone())
  const passing = new Group().add(...lengths)
  const passBy = (toGo: number) => {
    const wall = toGo + left
    const first = MathUtils.euclideanModulo(wall, TUNNEL.every) - IN_SIGHT
    for (const [i, piece] of lengths.entries()) {
      piece.position.x = first + i * TUNNEL.every
      piece.visible = piece.position.x + TUNNEL.every < wall + 0.01
    }
    scene.visible = toGo < IN_SIGHT * 2
  }
  passBy(0)
  const floor: Mesh[] = []
  const slabs = laid.build()
  slabs.traverse(part => { if (part instanceof Mesh) floor.push(part) })
  scene.add(painted.build(), slabs, hung)
  return { station: scene, tunnel: passing, passBy, floor: floor as [Mesh, ...Mesh[]] }
}
