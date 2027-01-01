import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, MeshStandardMaterial, Quaternion, SRGBColorSpace, Vector3 } from 'three'
import { dice } from './kit.ts'

const SIZE = 512

/** How the leaves sit on a card: in a round clump, or on strands that hang from its top edge. */
type Growth = 'clump' | 'strands'
const STRANDS = 9

/** Where each leaf goes on its card, in pixels from the top left. */
const placeLeaf = (growth: Growth, random: ReturnType<typeof dice>, long: number, lengths: readonly number[]): readonly [number, number] => {
  if (growth === 'clump') {
    const [angle, out] = [random.between(0, Math.PI * 2), Math.sqrt(random.roll()) * (SIZE / 2 - long)]
    return [SIZE / 2 + Math.cos(angle) * out, SIZE / 2 + Math.sin(angle) * out]
  }
  const strand = Math.floor(random.roll() * STRANDS)
  const down = random.roll() * lengths[strand]!
  const spread = 34 * (1 - down) + 8
  return [(strand + 0.5) / STRANDS * (SIZE - long * 2) + long + Math.sin(down * 7 + strand * 2) * 9 + random.between(-spread, spread) * 0.7, long + down * (SIZE - long * 2)]
}

/** A card of pale leaves, ready to be coloured. More leaves make it look further away. */
const drawLeaves = (growth: Growth, leaves: number, long: number, seed: number): CanvasTexture => {
  const canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
  const context = canvas.getContext('2d')!
  const random = dice(seed)
  const lengths = Array.from({ length: STRANDS }, () => random.between(0.4, 1))
  for (let i = 0; i < leaves; i++) {
    const depth = i / leaves
    context.save()
    context.translate(...placeLeaf(growth, random, long, lengths))
    context.rotate(random.between(0, Math.PI * 2))
    const [size, shade] = [long * random.between(0.6, 1), Math.round(60 + 150 * depth ** 1.3 + random.between(-22, 40))]
    context.fillStyle = `rgb(${shade},${shade},${shade})`
    context.beginPath()
    context.moveTo(0, -size)
    context.bezierCurveTo(size * 0.35, -size * 0.55, size * 0.75, -size * 0.1, size * 0.5, size * 0.45)
    context.quadraticCurveTo(size * 0.2, size * 0.7, 0, size * 0.5)
    context.quadraticCurveTo(-size * 0.2, size * 0.7, -size * 0.5, size * 0.45)
    context.bezierCurveTo(-size * 0.75, -size * 0.1, -size * 0.35, -size * 0.55, 0, -size)
    context.fill()
    context.strokeStyle = `rgba(255,255,255,${0.18 * depth})`
    context.lineWidth = Math.max(1, long * 0.05)
    context.beginPath()
    context.moveTo(0, -size * 0.8)
    context.lineTo(0, size * 0.5)
    context.stroke()
    context.restore()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** Lights cards of leaves as parts of a whole plant. `width` and `height` are the size of the picture on them, in pixels. */
export const lightAsLeaves = (material: MeshStandardMaterial, width: number, height: number): MeshStandardMaterial => {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;')
      // A low sun would otherwise give every leaf a pale sheen.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3( 0.0 );\nreflectedLight.indirectSpecular *= 0.3;')
      // Otherwise the back of each card is lit as if it faced the other way.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;')
      // Shrinking a texture thins out its edges, so distant leaves would vanish.
      .replace('#include <alphatest_fragment>', `vec2 stepped = fwidth( vMapUv ) * vec2( ${width}.0, ${height}.0 );
        diffuseColor.a *= 1.0 + 0.3 * max( 0.0, log2( max( stepped.x, stepped.y ) ) );
        #include <alphatest_fragment>`)
  }
  return material
}

/** Leaves for a canopy or a climbing plant. Use it on shapes from `growLeaves`, which carry the colours. `leaves` is how many are on each card, and `long` is how long one is in pixels. */
export const leafMaterial = ({ growth, leaves, long, seed }: { growth: Growth; leaves: number; long: number; seed: number }): MeshStandardMaterial => {
  const map = drawLeaves(growth, leaves, long, seed)
  // The glow stands in for sunlight coming through the leaves.
  const leafy = new MeshStandardMaterial({ map, alphaTest: 0.4, side: DoubleSide, roughness: 1, envMapIntensity: 0.5, vertexColors: true, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 })
  return lightAsLeaves(leafy, SIZE, SIZE)
}

/** One card of leaves. `out` is the way the plant's surface faces there. A hanging card stays upright, below `at`. */
export type Tuft = { at: Vector3; out: Vector3; size: number; colour: Color; isHanging?: true }

/** Joins cards of leaves into one shape. They are shaded as parts of a rounded plant. */
export const growLeaves = (tufts: readonly Tuft[], seed: number): BufferGeometry => {
  const random = dice(seed)
  const [position, normal, uv, colours, index] = [new Float32Array(tufts.length * 12), new Float32Array(tufts.length * 12), new Float32Array(tufts.length * 8), new Float32Array(tufts.length * 12), new Uint32Array(tufts.length * 6)]
  const [front, loose, turn, spin] = [new Vector3(0, 0, 1), new Vector3(), new Quaternion(), new Quaternion()]
  const CORNERS = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const
  tufts.forEach(({ at, out, size, colour, isHanging }, i) => {
    loose.set(random.between(-1, 1), isHanging ? 0 : random.between(-1, 1), random.between(-1, 1)).multiplyScalar(0.55).add(out)
    if (isHanging) turn.setFromUnitVectors(front, loose.setY(0).normalize())
    else turn.setFromUnitVectors(front, loose.normalize()).multiply(spin.setFromAxisAngle(front, random.between(0, Math.PI * 2)))
    const shade = random.between(0.72, 1.15)
    CORNERS.forEach(([x, y], corner) => {
      const n = i * 4 + corner
      const arm = new Vector3(x * size, (isHanging ? y - 0.5 : y) * size, 0).applyQuaternion(turn)
      position.set(arm.clone().add(at).toArray(), n * 3)
      normal.set(arm.multiplyScalar(0.7 / size).add(out).add(new Vector3(0, 0.25, 0)).normalize().toArray(), n * 3)
      uv.set([x + 0.5, y + 0.5], n * 2)
      colours.set([colour.r * shade, colour.g * shade, colour.b * shade], n * 3)
    })
    index.set([0, 1, 2, 0, 2, 3].map(corner => i * 4 + corner), i * 6)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new BufferAttribute(uv, 2))
  geometry.setAttribute('color', new BufferAttribute(colours, 3))
  return geometry.setIndex(new BufferAttribute(index, 1))
}
