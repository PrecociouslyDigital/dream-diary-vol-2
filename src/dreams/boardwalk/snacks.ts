import {
  BoxGeometry, BufferGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshPhysicalMaterial, Path, Shape,
} from 'three'

const TALL = 0.5
const SHEET = 0.012

const chocolate = new MeshPhysicalMaterial({ color: '#4a2412', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 })

/** Half the tower's width at a height from 0 to 1. */
const flare = (height: number) => 0.012 + 0.118 * Math.exp(-3.6 * height)

/** The part of a flat tower between two heights, each from 0 to 1. */
const towerPiece = (from: number, to: number): BufferGeometry => {
  const sheet = new Shape()
  const heights = Array.from({ length: 25 }, (_, i) => from + (to - from) * i / 24)
  sheet.moveTo(-flare(from), from * TALL)
  for (const h of heights) sheet.lineTo(-flare(h), h * TALL)
  for (const h of heights.toReversed()) sheet.lineTo(flare(h), h * TALL)
  if (from === 0) {
    sheet.lineTo(flare(0) - 0.045, 0)
    sheet.absarc(0, 0, flare(0) - 0.045, 0, Math.PI, false)
  }
  sheet.lineTo(-flare(from), from * TALL)

  const cross = (low: number, high: number) => {
    const [a, b] = [flare(low) - 0.011, flare(high) - 0.011]
    if (b < 0.006) return
    const [y0, y1] = [low * TALL + 0.005, high * TALL - 0.005]
    const middle = (y0 + y1) / 2
    const waist = (a + b) / 2
    const gap = 0.0045
    const hole = (...points: [number, number][]) => {
      const path = new Path()
      points.forEach(([x, y], i) => i === 0 ? path.moveTo(x, y) : path.lineTo(x, y))
      path.closePath()
      sheet.holes.push(path)
    }
    hole([-a + gap * 1.6, y0], [a - gap * 1.6, y0], [0, middle - gap])
    hole([-b + gap * 1.6, y1], [0, middle + gap], [b - gap * 1.6, y1])
    hole([-a, y0 + gap * 1.4], [-gap, middle], [-b, y1 - gap * 1.4], [-waist, middle])
    hole([a, y0 + gap * 1.4], [waist, middle], [b, y1 - gap * 1.4], [gap, middle])
  }
  for (const [low, high] of [[0.21, 0.31], [0.31, 0.41], [0.46, 0.55], [0.55, 0.63], [0.63, 0.7]] as const) if (low >= from && high <= to) cross(low, high)
  return new ExtrudeGeometry(sheet, { depth: SHEET, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1 }).translate(0, -(from + to) / 2 * TALL, -SHEET / 2)
}

export const PACK = { width: 0.2, height: 0.28, depth: 0.045 }

const clear = new MeshPhysicalMaterial({ color: '#eef4f6', transparent: true, opacity: 0.2, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, side: DoubleSide })

const pillow = (width: number, height: number, depth: number): BufferGeometry => {
  const bag = new BoxGeometry(width, height, 0.001, 18, 24, 1)
  const position = bag.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y] = [position.getX(i) / width * 2, position.getY(i) / height * 2]
    const puff = (1 - x ** 4) * (1 - y ** 6) * depth / 2
    const crinkle = 0.0016 * Math.sin(x * 11 + y * 17) * Math.sin(y * 23 - x * 7)
    position.setZ(i, Math.sign(position.getZ(i)) * (puff + crinkle * (1 - y ** 6)))
  }
  bag.computeVertexNormals()
  return bag
}

/** Loose pieces of a chocolate tower in a clear plastic bag. Nothing on it says what they make. */
export const chocolateKit = (): Group => {
  const piece = (geometry: BufferGeometry, x: number, y: number, z: number, turn: number) => {
    const mesh = new Mesh(geometry, chocolate)
    mesh.scale.setScalar(0.5)
    mesh.position.set(x, y, z)
    mesh.rotation.z = turn
    return mesh
  }
  const [arch, middle, spire] = [towerPiece(0, 0.42), towerPiece(0.42, 0.72), towerPiece(0.72, 1)]
  const square = (size: number) => new BoxGeometry(size, size, SHEET)
  const bag = new Mesh(pillow(PACK.width, PACK.height, PACK.depth), clear)
  bag.position.y = PACK.height / 2
  const kit = new Group()
  kit.add(
    piece(arch, -0.02, 0.066, 0.006, 0.14), piece(arch, 0.022, 0.07, -0.007, -0.3),
    piece(middle, -0.05, 0.152, 0.004, 0.75), piece(middle, 0.035, 0.158, 0.005, -0.5),
    piece(spire, 0.066, 0.115, 0.01, 0.35), piece(spire, -0.068, 0.07, 0.009, -0.12),
    piece(square(0.1), 0, 0.172, -0.005, 0.4), piece(square(0.07), 0.05, 0.05, 0.012, 0.9),
    bag,
  )
  return kit
}
