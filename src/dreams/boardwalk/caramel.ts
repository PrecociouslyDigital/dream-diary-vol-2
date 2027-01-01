import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3,
} from 'three'
import { dice } from '../../engine/kit.ts'
import { rest } from '../../engine/pace.ts'
import { planFood, SLIDE, topOf } from './morsels.ts'
import { along, bowl, CELLS, RIM, SPAN, Syrup } from './syrup.ts'

/** A potato crisp held up to the light. */
const crispPicture = () => {
  const SIZE = 256
  const random = dice(63)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const context = canvas.getContext('2d')!
  const dab = (x: number, y: number, radius: number, inner: string, outer: string) => {
    const wash = context.createRadialGradient(x, y, 0, x, y, radius)
    wash.addColorStop(0, inner)
    wash.addColorStop(1, outer)
    context.fillStyle = wash
    context.fillRect(0, 0, SIZE, SIZE)
  }
  const spot = () => [random.between(20, SIZE - 20), random.between(20, SIZE - 20)] as const
  context.fillStyle = 'rgb(244 200 92 / 0.8)'
  context.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 26; i++) dab(...spot(), random.between(14, 44), `rgb(226 150 44 / ${random.between(0.1, 0.34)})`, 'rgb(226 150 44 / 0)')
  context.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 34; i++) dab(...spot(), random.between(6, 20), `rgb(0 0 0 / ${random.between(0.2, 0.42)})`, 'rgb(0 0 0 / 0)')
  context.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 34; i++) {
    context.beginPath()
    context.arc(...spot(), random.between(4, 13), 0, Math.PI * 2)
    context.strokeStyle = `rgb(255 236 170 / ${random.between(0.2, 0.5)})`
    context.lineWidth = random.between(1, 2.4)
    context.stroke()
  }
  const edge = context.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.36, SIZE / 2, SIZE / 2, SIZE / 2)
  edge.addColorStop(0, 'rgb(168 88 20 / 0)')
  edge.addColorStop(0.75, 'rgb(176 96 24 / 0.35)')
  edge.addColorStop(1, 'rgb(120 56 10 / 0.95)')
  context.fillStyle = edge
  context.fillRect(0, 0, SIZE, SIZE)
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  return picture
}

const [THIN, THICK] = [new Color('#f7cf86'), new Color('#dc9a4a')]

/** Draws the syrup as one glossy skin. */
const buildSkin = (syrup: Syrup) => {
  const geometry = new BufferGeometry()
  const [positions, normals, colours] = [3, 3, 4].map(size => new BufferAttribute(new Float32Array(CELLS * CELLS * size), size).setUsage(DynamicDrawUsage)) as [BufferAttribute, BufferAttribute, BufferAttribute]
  const corners: number[] = []
  for (let row = 0; row < CELLS - 1; row++) for (let col = 0; col < CELLS - 1; col++) {
    if (Math.hypot(along(col) + SPAN / CELLS / 2, along(row) + SPAN / CELLS / 2) > RIM) continue
    const i = row * CELLS + col
    corners.push(i, i + CELLS, i + 1, i + 1, i + CELLS, i + CELLS + 1)
  }
  geometry.setAttribute('position', positions).setAttribute('normal', normals).setAttribute('color', colours).setIndex(corners)
  const mesh = new Mesh(geometry, new MeshPhysicalMaterial({ vertexColors: true, transparent: true, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.3, emissive: '#b06c2c', emissiveIntensity: 0.45, side: DoubleSide }))
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  const [normal, colour] = [new Vector3(), new Color()]
  const draw = () => {
    const { skin, depth } = syrup
    for (let i = 0; i < CELLS * CELLS; i++) {
      const [col, row] = [i % CELLS, Math.floor(i / CELLS)]
      positions.setXYZ(i, along(col), skin[i]!, along(row))
      const slope = (step: number, isEdge: boolean) => isEdge ? 0 : (skin[i - step]! - skin[i + step]!) / (2 * SPAN / CELLS)
      normal.set(slope(1, col === 0 || col === CELLS - 1), 1, slope(CELLS, row === 0 || row === CELLS - 1)).normalize()
      normals.setXYZ(i, normal.x, normal.y, normal.z)
      const thickness = MathUtils.smoothstep(depth[i]!, 0.0006, 0.009)
      colour.copy(THIN).lerp(THICK, thickness)
      colours.setXYZW(i, colour.r, colour.g, colour.b, Math.min(0.97, MathUtils.smoothstep(depth[i]!, 0.0001, 0.0024) * 0.84 + thickness * 0.14))
    }
    for (const attribute of [positions, normals, colours]) attribute.needsUpdate = true
  }
  return { mesh, draw }
}

type Bubble = { x: number; z: number; size: number; age: number; life: number }
const FOAM = { bubbles: 620, smallest: 0.0009, biggest: 0.0046, loud: 0.0033 }

/** A bubble's wall: pale round the edge and nearly clear in the middle. */
const froth = new ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: `
    varying vec3 facing; varying vec3 toEye;
    void main() {
      vec4 spot = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      facing = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
      toEye = normalize(-spot.xyz);
      gl_Position = projectionMatrix * spot;
    }`,
  fragmentShader: `
    varying vec3 facing; varying vec3 toEye;
    void main() {
      vec3 n = normalize(facing);
      float edge = pow(1.0 - clamp(dot(n, normalize(toEye)), 0.0, 1.0), 1.6);
      float shine = pow(clamp(dot(n, normalize(vec3(0.25, 0.85, 0.45))), 0.0, 1.0), 60.0);
      vec3 colour = mix(vec3(0.8, 0.46, 0.16), vec3(1.0, 0.92, 0.74), edge) + shine;
      gl_FragColor = vec4(colour, clamp(0.22 + edge * 0.7 + shine, 0.0, 1.0));
      #include <colorspace_fragment>
    }`,
})

const buildFoam = (syrup: Syrup, onPop: (size: number) => void) => {
  const random = dice(29)
  const mesh = new InstancedMesh(new SphereGeometry(1, 12, 8), froth, FOAM.bubbles)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  const bubbles: Bubble[] = []
  /** Bubbles rise where the syrup is deep, mostly up against another bubble. */
  const spot = (size: number): { x: number; z: number } => {
    for (let tries = 0; tries < 12; tries++) {
      const angle = random.between(0, Math.PI * 2)
      const beside = random.chance(0.8) ? bubbles[Math.floor(random.roll() * bubbles.length)] : undefined
      const out = beside ? (beside.size + size) * 0.85 : Math.sqrt(random.roll()) * 0.075
      const [x, z] = [(beside?.x ?? 0) + Math.cos(angle) * out, (beside?.z ?? 0) + Math.sin(angle) * out]
      if (Math.hypot(x, z) < RIM - 0.006 && syrup.depthAt(x, z) > 0.0011 + size * 0.2) return { x, z }
    }
    return { x: 0, z: 0 }
  }
  const rise = (): Bubble => {
    const size = FOAM.smallest + (FOAM.biggest - FOAM.smallest) * random.roll() ** 2.6
    return { ...spot(size), size, age: 0, life: random.between(0.7, 1.4) + size * 420 }
  }
  for (let i = 0; i < FOAM.bubbles; i++) {
    const bubble = rise()
    bubbles.push({ ...bubble, age: random.between(0, bubble.life) })
  }
  const place = new Matrix4()
  return {
    mesh,
    fizz(seconds: number, angle: number) {
      bubbles.forEach((bubble, i) => {
        bubble.age += seconds
        bubble.z += syrup.speedAt(bubble.x, bubble.z, angle) * seconds
        const isDry = syrup.depthAt(bubble.x, bubble.z) < 0.0008 || Math.hypot(bubble.x, bubble.z) > RIM - 0.004
        if (bubble.age > bubble.life || isDry) {
          if (!isDry && bubble.size > FOAM.loud) onPop((bubble.size - FOAM.loud) / (FOAM.biggest - FOAM.loud))
          bubbles[i] = rise()
        }
        const { x, z, size, age, life } = bubbles[i]!
        const grown = size * Math.sqrt(Math.min(1, age / life / 0.7)) * (1 + 0.16 * MathUtils.smoothstep(age / life, 0.92, 1))
        place.makeScale(grown, grown * 0.85, grown).setPosition(x, syrup.skinAt(x, z) + grown * 0.22, z)
        mesh.setMatrixAt(i, place)
      })
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

type Strand = { food: Vector3; pan: Vector3; radius: number }
const RINGS = 12
const AROUND = 6

/** Threads that stretch between the food and the pan as the food slides. */
const planStrands = (tops: (x: number, z: number) => number): Strand[] => {
  const random = dice(8)
  const strands: Strand[] = []
  for (let tries = 0; strands.length < 8 && tries < 4000; tries++) {
    const [x, z] = [random.between(-0.06, 0.06), random.between(-0.066, 0.03)]
    const [height, behind] = [tops(x, z), tops(x, z - 0.006)]
    if (height < 0.006 || behind > height - 0.004) continue
    const [toX, toZ] = [x + random.between(-0.006, 0.006), z - random.between(0.008, 0.016)]
    if (Math.hypot(toX, toZ) > RIM - 0.008) continue
    strands.push({ food: new Vector3(x, height, z), pan: new Vector3(toX, Math.max(tops(toX, toZ), bowl(Math.hypot(toX, toZ))) + 0.001, toZ), radius: random.between(0.0018, 0.0032) })
  }
  return strands
}

const buildStrands = (strands: readonly Strand[]) => {
  const geometry = new BufferGeometry()
  const count = strands.length * (RINGS + 1) * AROUND
  const positions = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage)
  const normals = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage)
  const corners = strands.flatMap((_, s) => Array.from({ length: RINGS * AROUND }, (_, i) => {
    const base = s * (RINGS + 1) * AROUND
    const [ring, side] = [Math.floor(i / AROUND) * AROUND, i % AROUND]
    const next = (side + 1) % AROUND
    return [base + ring + side, base + ring + next, base + ring + AROUND + side, base + ring + next, base + ring + AROUND + next, base + ring + AROUND + side]
  }).flat())
  geometry.setAttribute('position', positions).setAttribute('normal', normals).setIndex(corners)
  const mesh = new Mesh(geometry, new MeshPhysicalMaterial({ color: '#f0c070', roughness: 0.3, envMapIntensity: 0.15, emissive: '#b06c2c', emissiveIntensity: 0.45, transparent: true, opacity: 0.9 }))
  mesh.frustumCulled = false
  const [centre, end, out, side, upwards] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  return {
    mesh,
    stretch(slid: number, angle: number) {
      mesh.visible = slid > 0.02
      strands.forEach(({ food, pan, radius }, s) => {
        end.copy(food).setZ(food.z + slid * SLIDE)
        const lengthened = pan.distanceTo(end) / pan.distanceTo(food)
        const way = out.copy(end).sub(pan).normalize()
        side.set(1, 0, 0).addScaledVector(way, -way.x).normalize()
        upwards.crossVectors(way, side)
        for (let ring = 0; ring <= RINGS; ring++) {
          const t = ring / RINGS
          const middle = 4 * t * (1 - t)
          const sag = middle * 0.003 * (0.4 + slid)
          centre.copy(pan).lerp(end, t)
          centre.y -= Math.cos(angle) * sag
          centre.z += Math.sin(angle) * sag
          const thick = radius * MathUtils.lerp(1, 0.4 / lengthened, Math.sqrt(middle))
          for (let i = 0; i < AROUND; i++) {
            const turn = i / AROUND * Math.PI * 2
            const at = (s * (RINGS + 1) + ring) * AROUND + i
            const [c, n] = [Math.cos(turn), Math.sin(turn)]
            const [nx, ny, nz] = [side.x * c + upwards.x * n, side.y * c + upwards.y * n, side.z * c + upwards.z * n]
            normals.setXYZ(at, nx, ny, nz)
            positions.setXYZ(at, centre.x + nx * thick, centre.y + ny * thick, centre.z + nz * thick)
          }
        }
      })
      positions.needsUpdate = normals.needsUpdate = true
    },
  }
}

/** How many seconds the food lags behind the pan. */
const DRAG = 1.6
/** Seconds the syrup settles before anyone sees it. */
const SETTLING = 2

/** `onPop` hears about the bigger bubbles as they burst, with their size from 0 to 1. */
export const caramelMess = async (onPop: (size: number) => void) => {
  const food = planFood()
  const tops = topOf(food)
  const lumps = (x: number, z: number) => 0.5 + 0.5 * Math.sin(x * 210 + 1.3) * Math.sin(z * 180 + x * 90)
  const syrup = new Syrup(tops, (x, z, height) => height > 0
    ? 0.0022 + 0.0068 * lumps(x, z) ** 2
    : Math.hypot(x, z) < 0.072 ? 0.014 : 0)
  for (let t = 0; t < SETTLING; t += 1 / 60) {
    syrup.update(1 / 60, 0, 0)
    await rest()
  }

  const mess = new Group()
  const crisp = crispPicture()
  const looks = {
    shrimp: new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: DoubleSide }),
    chip: new MeshStandardMaterial({ map: crisp, emissiveMap: crisp, emissive: '#8a6428', transparent: true, roughness: 0.38, side: DoubleSide }),
  }
  const pieces = food.map(({ kind, geometry, morsel: { at, turn, tip } }) => {
    const mesh = new Mesh(geometry, looks[kind])
    mesh.position.set(...at)
    mesh.rotation.set(tip, turn, 0, 'YXZ')
    return { mesh, z: at[2] }
  })
  const [skin, foam, strands] = [buildSkin(syrup), buildFoam(syrup, onPop), buildStrands(planStrands(tops))]
  mess.add(...pieces.map(p => p.mesh), strands.mesh, skin.mesh, foam.mesh)

  let slid = 0
  skin.draw()
  foam.fizz(0, 0)
  strands.stretch(0, 0)
  return {
    food: mess,
    /** `angle` is how far the pan is tipped towards +z, in radians, and `tilt` is the same from 0 to 1. */
    cook(seconds: number, angle: number, tilt: number) {
      slid += (tilt - slid) * (1 - Math.exp(-seconds / DRAG))
      // The food moves in small steps, so the syrup rarely has to work out its height again.
      const shift = Math.round(slid * 40) / 40
      for (const { mesh, z } of pieces) mesh.position.z = z + shift * SLIDE
      syrup.update(seconds, angle, shift * SLIDE)
      strands.stretch(shift, angle)
      skin.draw()
      foam.fizz(seconds, angle)
    },
  }
}
