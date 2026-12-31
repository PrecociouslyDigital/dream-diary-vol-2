import {
  BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, ExtrudeGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Path, Shape,
  SRGBColorSpace, DoubleSide, type Object3D,
} from 'three'
import { dice, scatter, type Placement } from '../../engine/kit.ts'

const TALL = 0.5
const SHEET = 0.012

const chocolate = new MeshPhysicalMaterial({ color: '#4a2412', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 })

/** Half the tower's width at a height from 0 to 1. */
const flare = (height: number) => 0.012 + 0.118 * Math.exp(-3.6 * height)

const towerSheet = (): BufferGeometry => {
  const sheet = new Shape()
  const heights = Array.from({ length: 25 }, (_, i) => i / 24)
  sheet.moveTo(-flare(0), 0)
  for (const h of heights) sheet.lineTo(-flare(h), h * TALL)
  for (const h of heights.toReversed()) sheet.lineTo(flare(h), h * TALL)
  sheet.lineTo(flare(0) - 0.045, 0)
  sheet.absarc(0, 0, flare(0) - 0.045, 0, Math.PI, false)
  sheet.lineTo(-flare(0), 0)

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
  for (const [low, high] of [[0.21, 0.31], [0.31, 0.41], [0.46, 0.55], [0.55, 0.63], [0.63, 0.7]] as const) cross(low, high)
  return new ExtrudeGeometry(sheet, { depth: SHEET, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1 }).translate(0, 0, -SHEET / 2)
}

/** Slotted together from flat sheets, like a cardboard model kit. */
export const chocolateTower = (): Group => {
  const tower = new Group()
  const sheet = towerSheet()
  const across = new Mesh(sheet, chocolate)
  const along = new Mesh(sheet, chocolate)
  along.rotation.y = Math.PI / 2
  tower.add(across, along)
  for (const [height, spread] of [[0.2, 0.03], [0.435, 0.018], [0.86, 0.014]] as const) {
    const width = (flare(height) + spread) * 2
    const deck = new Mesh(new BoxGeometry(width, SHEET * 0.8, width), chocolate)
    deck.position.y = height * TALL
    tower.add(deck)
  }
  tower.rotation.y = Math.PI / 5
  return tower
}

const drawTower = (context: CanvasRenderingContext2D, x: number, ground: number, tall: number) => {
  const width = (h: number) => flare(h) / TALL * tall
  context.beginPath()
  for (let h = 0; h <= 1; h += 0.02) context.lineTo(x - width(h), ground - h * tall)
  for (let h = 1; h >= 0; h -= 0.02) context.lineTo(x + width(h), ground - h * tall)
  context.lineTo(x + width(0) * 0.62, ground)
  context.arc(x, ground, width(0) * 0.62, 0, Math.PI, true)
  context.fill()
  for (const h of [0.2, 0.435, 0.86]) context.fillRect(x - width(h) * 1.25, ground - h * tall - tall * 0.012, width(h) * 2.5, tall * 0.024)
}

export const BOX = { width: 0.34, height: 0.46, depth: 0.07 }

/** The box the kit comes in. */
export const kitBox = (): Mesh => {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 692
  const context = canvas.getContext('2d')!
  const sky = context.createLinearGradient(0, 0, 0, 692)
  sky.addColorStop(0, '#2b4f9e')
  sky.addColorStop(0.62, '#f0a6a0')
  sky.addColorStop(0.63, '#7a9a4c')
  sky.addColorStop(1, '#4d7037')
  context.fillStyle = sky
  context.fillRect(0, 0, 512, 692)
  context.fillStyle = '#c23a30'
  context.fillRect(0, 0, 512, 54)
  context.fillStyle = '#f3e3c3'
  context.fillRect(0, 54, 512, 8)
  context.fillStyle = '#2e1409'
  drawTower(context, 262, 604, 510)
  context.fillStyle = '#6b3518'
  drawTower(context, 254, 600, 510)
  context.fillStyle = '#f3e3c3'
  context.beginPath()
  context.arc(420, 590, 74, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#5a2b14'
  for (const [x, y] of [[372, 552], [424, 552], [372, 600], [424, 600]] as const) context.fillRect(x, y, 46, 42)
  context.fillStyle = 'rgb(255 255 255 / 0.18)'
  for (const [x, y] of [[372, 552], [424, 552], [372, 600], [424, 600]] as const) context.fillRect(x + 5, y + 5, 36, 6)
  const front = new CanvasTexture(canvas)
  front.colorSpace = SRGBColorSpace
  front.anisotropy = 8
  const card = new MeshStandardMaterial({ color: '#2b4f9e', roughness: 0.5 })
  const red = new MeshStandardMaterial({ color: '#c23a30', roughness: 0.5 })
  const picture = new MeshStandardMaterial({ map: front, roughness: 0.35 })
  const box = new Mesh(new BoxGeometry(BOX.width, BOX.height, BOX.depth), [card, card, red, card, picture, card])
  box.geometry.translate(0, BOX.height / 2, 0)
  return box
}

const crisp = (): BufferGeometry => {
  const chip = new CircleGeometry(0.03, 14, 0, Math.PI * 2)
  const position = chip.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y] = [position.getX(i), position.getY(i)]
    position.setXYZ(i, x * 1.2, y * 0.95, 9 * (x * x - y * y) + 0.0025 * Math.sin(x * 190))
  }
  chip.computeVertexNormals()
  return chip
}

/** Shrimp and potato chips in caramel, heaped to fill a pot of the given radius. */
export const caramelHeap = (shrimp: Object3D, radius: number): Group => {
  const random = dice(3)
  const glaze = (colour: string) => new MeshPhysicalMaterial({ color: colour, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, side: DoubleSide })
  const heap = (count: number, scale: number, lift: number): Placement[] => Array.from({ length: count }, () => {
    const [out, around] = [Math.sqrt(random.roll()) * radius * 0.93, random.between(0, Math.PI * 2)]
    const dome = 0.075 * (1 - (out / radius) ** 2)
    return {
      at: [Math.cos(around) * out, dome + lift + random.between(-0.02, 0.008), Math.sin(around) * out],
      turn: [random.between(-125, -55), random.between(0, 360), random.between(-35, 35)],
      scale: scale * random.between(0.8, 1.15),
    }
  })
  const coated = shrimp.clone()
  coated.traverse(part => { if (part instanceof Mesh) part.material = glaze('#c4581c') })
  const curled: Placement[] = heap(34, 1.05, 0.022).map(p => ({ ...p, turn: [random.between(-25, 25), random.between(0, 360), random.between(-30, 30)] }))
  const group = new Group()
  group.add(
    scatter(new Mesh(crisp(), glaze('#d98a2b')), heap(210, 1, 0)),
    scatter(new Mesh(crisp(), glaze('#a9561a')), heap(90, 0.9, 0)),
    scatter(coated, curled),
  )
  return group
}
