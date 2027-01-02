import {
  Box3, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, Euler, Float32BufferAttribute, FrontSide, Group, InstancedMesh, MathUtils, Matrix3, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, Quaternion, TubeGeometry, Vector3, type Material,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Metres } from './dream.ts'
import { rest } from './pace.ts'

/** `turn` is in degrees. */
export type Placement = { at: Metres; turn?: Metres; scale?: number }

export const matrix = ({ at, turn = [0, 0, 0], scale = 1 }: Placement) => {
  const [x, y, z] = turn.map(MathUtils.degToRad) as [number, number, number]
  return new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ')), new Vector3(scale, scale, scale))
}

/** A box whose UVs are in metres, so tiling materials keep their real size on it. */
export const block = (width: number, height: number, depth: number): BufferGeometry => {
  const geometry = new BoxGeometry(width, height, depth)
  const uv = geometry.getAttribute('uv')
  const faces = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]] as const
  faces.forEach(([u, v], face) => {
    for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v)
  })
  return geometry
}

const painted = new MeshBasicMaterial({ vertexColors: true })

const dye = (geometry: BufferGeometry, { r, g, b }: Color) => {
  const { count } = geometry.getAttribute('position')
  geometry.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3))
}

/** Collects static geometry and draws it with one call per material. A plain colour in place of a material ignores light and shadow. */
export class Batch {
  readonly #parts: { material: Material; geometry: BufferGeometry }[] = []

  add(paint: Material | Color, shape: BufferGeometry, placement: Placement) {
    const geometry = (shape.index ? shape.toNonIndexed() : shape.clone()).applyMatrix4(matrix(placement))
    if (paint instanceof Color) dye(geometry, paint)
    this.#parts.push({ material: paint instanceof Color ? painted : paint, geometry })
  }

  /** `every` cuts it into lengths of this many metres along x, so that the ones out of view aren't drawn. */
  build(every = Infinity): Group { return new Group().add(...this.#meshes(every)) }

  /** `build` for big batches. It calls `rest` between meshes. */
  async buildSlowly(every = Infinity): Promise<Group> {
    const group = new Group()
    for (const mesh of this.#meshes(every)) {
      group.add(mesh)
      await rest()
    }
    return group
  }

  *#meshes(every: number): Generator<Mesh> {
    const lengthOf = (geometry: BufferGeometry) => {
      geometry.computeBoundingBox()
      return Math.floor(geometry.boundingBox!.min.x / every)
    }
    for (const [material, parts] of Map.groupBy(this.#parts, part => part.material)) {
      const lengths = every === Infinity ? [parts] : Map.groupBy(parts, part => lengthOf(part.geometry)).values()
      for (const length of lengths) {
        const mesh = new Mesh(mergeGeometries(length.map(part => part.geometry)), material)
        mesh.castShadow = mesh.receiveShadow = true
        // Drawn after the walls, so that pixels behind a wall are skipped.
        if (material === painted) mesh.renderOrder = 1
        yield mesh
      }
    }
  }
}

/** Many copies of one model, with one draw call per mesh in it. `dyes` multiply the colours of each copy. */
export const scatter = (model: Object3D, placements: readonly Placement[], dyes?: readonly Color[]): Group => {
  const group = new Group()
  model.updateMatrixWorld(true)
  model.traverse(part => {
    if (!(part instanceof Mesh)) return
    const copies = new InstancedMesh(part.geometry, part.material, placements.length)
    placements.forEach((p, i) => copies.setMatrixAt(i, matrix(p).multiply(part.matrixWorld)))
    dyes?.forEach((dye, i) => copies.setColorAt(i, dye))
    copies.castShadow = copies.receiveShadow = true
    copies.computeBoundingSphere()
    group.add(copies)
  })
  return group
}

/** Seeded random numbers, so a scene looks the same on every visit. */
export const dice = (seed: number) => {
  let state = seed
  const roll = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    roll,
    between: (min: number, max: number) => min + roll() * (max - min),
    chance: (probability: number) => roll() < probability,
    pick: <const T extends readonly [unknown, ...unknown[]]>(options: T): T[number] => options[Math.floor(roll() * options.length)] ?? options[0],
  }
}

/** Moves one named object out of a model that holds several, onto its own origin. */
export const variant = (model: Object3D, name: string): Object3D => {
  const found = model.getObjectByName(name)
  if (!found) throw new Error(`No "${name}" in this model`)
  const box = new Box3().setFromObject(found)
  const holder = new Group()
  found.position.sub(new Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2))
  holder.add(found)
  return holder
}

/** Makes a sign give off light. */
export const glow = (model: Object3D, strength: number): Object3D => {
  model.traverse(part => {
    if (!(part instanceof Mesh)) return
    const lit = (material: Material) => {
      if (!(material instanceof MeshStandardMaterial)) return material
      const copy = material.clone()
      if (!copy.emissiveMap && copy.emissive.getHex() === 0) {
        copy.emissiveMap = copy.map
        copy.emissive.set(copy.map ? 'white' : copy.color)
      }
      copy.emissiveIntensity = strength
      return copy
    }
    part.material = Array.isArray(part.material) ? part.material.map(lit) : lit(part.material)
  })
  return model
}

export const cable = (from: Metres, to: Metres, sag: number, radius: number): BufferGeometry => {
  const [a, b] = [new Vector3(...from), new Vector3(...to)]
  const points = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12
    return a.clone().lerp(b, t).add(new Vector3(0, -4 * sag * t * (1 - t), 0))
  })
  return new TubeGeometry(new CatmullRomCurve3(points), 16, radius, 4)
}

/** The triangles of a model that `isKept` picks by their middle point. They stay where they were. */
export const sift = (model: Object3D, isKept: (middle: Vector3, material: Material) => boolean): Group => {
  const group = new Group()
  model.updateMatrixWorld(true)
  model.traverse(part => {
    if (!(part instanceof Mesh)) return
    const whole = (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()).applyMatrix4(part.matrixWorld) as BufferGeometry
    const position = whole.getAttribute('position')
    const corner = new Vector3()
    const kept: number[] = []
    for (let i = 0; i < position.count; i += 3) {
      const middle = new Vector3()
      for (const n of [0, 1, 2]) middle.add(corner.fromBufferAttribute(position, i + n))
      if (isKept(middle.divideScalar(3), part.material)) kept.push(i, i + 1, i + 2)
    }
    if (kept.length > 0) group.add(new Mesh(whole.setIndex(kept).toNonIndexed(), part.material))
  })
  return group
}

/** The part of a model between two points along one axis, left where it was. */
export const cut = (model: Object3D, axis: 'x' | 'y' | 'z', from: number, to: number): Group => sift(model, middle => middle[axis] >= from && middle[axis] <= to)

/** Maps a shape so that a tiling material shows at its real size. The texture runs along z, or along x on walls that face z. */
export const clad = (geometry: BufferGeometry): BufferGeometry => {
  const clad = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  const [position, normal] = [clad.getAttribute('position'), clad.getAttribute('normal')]
  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))]
    uv.set(nz > Math.max(nx, ny) ? [x, y] : [z, ny > nx ? x / Math.max(ny, 0.3) : y], i * 2)
  }
  return clad.setAttribute('uv', new Float32BufferAttribute(uv, 2))
}

/** The same as `cut`, but stood on its own origin. */
export const slice = (model: Object3D, axis: 'x' | 'y' | 'z', from: number, to: number): Group => {
  const group = cut(model, axis, from, to)
  const box = new Box3().setFromObject(group)
  const base = new Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2)
  for (const piece of group.children) if (piece instanceof Mesh) piece.geometry.translate(-base.x, -base.y, -base.z)
  return group
}

/** A placement given relative to another one. */
export const within = (outer: Placement, inner: Placement): Placement => {
  const at = new Vector3(...inner.at).applyMatrix4(matrix(outer))
  const [ox, oy, oz] = outer.turn ?? [0, 0, 0]
  const [ix, iy, iz] = inner.turn ?? [0, 0, 0]
  return { at: [at.x, at.y, at.z], turn: [ox + ix, oy + iy, oz + iz], scale: (outer.scale ?? 1) * (inner.scale ?? 1) }
}

/**
 * Swaps the painted glass in a model for clear glass and makes the rest of that piece solid.
 * This stops the frame of a glass dome from showing through itself.
 * `isGlass` picks out the glass by its place on the texture.
 */
export const glazed = (model: Object3D, isGlass: (u: number, v: number) => boolean): Object3D => {
  const pieces: Mesh<BufferGeometry, MeshStandardMaterial>[] = []
  model.traverse(part => { if (part instanceof Mesh && part.material instanceof MeshStandardMaterial && part.material.transparent) pieces.push(part) })
  for (const piece of pieces) {
    const whole = piece.geometry.index ? piece.geometry.toNonIndexed() : piece.geometry
    const uv = whole.getAttribute('uv')
    const [glass, frame]: [number[], number[]] = [[], []]
    for (let i = 0; i < uv.count; i += 3) {
      const [u, v] = [(uv.getX(i) + uv.getX(i + 1) + uv.getX(i + 2)) / 3, (uv.getY(i) + uv.getY(i + 1) + uv.getY(i + 2)) / 3]
      ;(isGlass(u, v) ? glass : frame).push(i, i + 1, i + 2)
    }
    const pane = new Mesh(whole.clone().setIndex(glass), new MeshStandardMaterial({ color: '#f4fbff', transparent: true, opacity: 0.1, roughness: 0.05, side: FrontSide, depthWrite: false }))
    pane.renderOrder = 1
    piece.geometry = whole.clone().setIndex(frame)
    piece.material = Object.assign(piece.material.clone(), { transparent: false, depthWrite: true, alphaTest: 0.4 })
    piece.add(pane)
  }
  return model
}

/** The separate pieces of a shape, each as a list of its corners. Corners at the same spot count as joined. Add 'uv' to `joinedBy` to also split the pieces where their texture is cut. */
export const piecesOf = (geometry: BufferGeometry, joinedBy: readonly ('position' | 'uv')[] = ['position']): number[][] => {
  const [position, index] = [geometry.getAttribute('position'), geometry.index]
  const compared = joinedBy.map(name => geometry.getAttribute(name))
  const parent = Array.from({ length: position.count }, (_, i) => i)
  const root = (i: number): number => parent[i] === i ? i : parent[i] = root(parent[i]!)
  const firstAt = new Map<string, number>()
  for (let i = 0; i < position.count; i++) {
    const key = compared.flatMap(attribute => Array.from({ length: attribute.itemSize }, (_, part) => attribute.getComponent(i, part).toFixed(4))).join()
    parent[root(i)] = root(firstAt.get(key) ?? i)
    if (!firstAt.has(key)) firstAt.set(key, i)
  }
  const corner = (i: number) => index ? index.getX(i) : i
  for (let i = 0; i < (index?.count ?? position.count); i += 3) for (const next of [1, 2]) parent[root(corner(i + next))] = root(corner(i))
  return [...Map.groupBy(parent.keys(), root).values()]
}

/**
 * Shifts separate pieces within a model's meshes.
 * `move` gets each piece's bounding box, in the mesh's own coordinates, and returns an offset for the pieces it wants to shift.
 */
export const shiftPieces = (model: Object3D, move: (piece: Box3) => Vector3 | undefined): Object3D => {
  model.traverse(part => {
    if (!(part instanceof Mesh)) return
    const geometry = part.geometry.clone() as BufferGeometry
    const position = geometry.getAttribute('position')
    const point = (i: number) => new Vector3().fromBufferAttribute(position, i)
    for (const corners of piecesOf(geometry)) {
      const by = move(new Box3().setFromPoints(corners.map(point)))
      if (by) for (const i of corners) position.setXYZ(i, ...point(i).add(by).toArray())
    }
    part.geometry = geometry
  })
  return model
}

/** Takes separate pieces out of a model's meshes. `isGone` gets each piece's bounding box, in the mesh's own coordinates. */
export const dropPieces = (model: Object3D, isGone: (piece: Box3) => boolean): Object3D => {
  model.traverse(part => {
    if (!(part instanceof Mesh)) return
    const geometry = part.geometry.clone() as BufferGeometry
    const position = geometry.getAttribute('position')
    const gone = new Set(piecesOf(geometry).filter(corners => isGone(new Box3().setFromPoints(corners.map(i => new Vector3().fromBufferAttribute(position, i))))).flat())
    const corners = geometry.index ? [...geometry.index.array] : Array.from({ length: position.count }, (_, i) => i)
    part.geometry = geometry.setIndex(corners.filter(i => !gone.has(i)))
  })
  return model
}

/** Swaps the model's materials for flat ones that ignore light and shadow. */
export const fullbright = (model: Object3D): Object3D => {
  const flattened = new Map<Material, Material>()
  const flatten = (material: Material): Material => {
    if (!(material instanceof MeshStandardMaterial)) return material
    const known = flattened.get(material)
    if (known) return known
    const { map, color, transparent, opacity, alphaTest, side, vertexColors, depthWrite } = material
    const flat = new MeshBasicMaterial({ map, color, transparent, opacity, alphaTest, side, vertexColors, depthWrite })
    flattened.set(material, flat)
    return flat
  }
  model.traverse(part => {
    if (part instanceof Mesh) part.material = Array.isArray(part.material) ? part.material.map(flatten) : flatten(part.material)
  })
  return model
}

/** Paints soft light from above onto a model, in place of the scene's light and shadow. `isGlowing` keeps its glowing parts bright. */
export const paintedLight = (model: Object3D, isGlowing: boolean): Object3D => {
  model.traverse(part => {
    if (!(part instanceof Mesh)) return
    const geometry = part.geometry.clone() as BufferGeometry
    if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals()
    const [normal, turned] = [geometry.getAttribute('normal'), new Matrix3().getNormalMatrix(part.matrixWorld)]
    const light = Array.from({ length: normal.count }, (_, i) => {
      const { y, z } = new Vector3().fromBufferAttribute(normal, i).applyNormalMatrix(turned)
      return 0.68 + 0.27 * y + 0.12 * z
    })
    geometry.setAttribute('color', new Float32BufferAttribute(light.flatMap(n => [n, n, n]), 3))
    part.geometry = geometry
    const { material } = part
    if (!(material instanceof MeshStandardMaterial)) return
    part.material = Object.assign(material.clone(), isGlowing && material.emissive.getHex() !== 0 ? { color: material.emissive, map: material.emissiveMap } : { vertexColors: true })
  })
  return fullbright(model)
}
