import { CanvasTexture, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Matrix4 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { material } from '../../engine/assets.ts'
import { dice, matrix } from '../../engine/kit.ts'
import { lightAsLeaves } from '../../engine/leaves.ts'
import { patchOne } from '../../engine/light.ts'
import { rest } from '../../engine/pace.ts'
import { DRAWN_ONCE } from '../../engine/stage.ts'

/** What the mall looks out on, measured from the mall: a river, and a green hill behind it that slopes down to the right, with more hills beyond. The water's edges are at `near` and `far`. */
export const WATER = { y: -17, near: -95, far: -300 } as const

const mound = (x: number, middle: number, wide: number) => Math.exp(-(((x - middle) / wide) ** 2))
const bumpy = (x: number, z: number) => Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017) + 0.5 * Math.sin(x * 0.047 + z * 0.031) + 0.25 * Math.sin(x * 0.11 - z * 0.09)
const bankAt = (edge: number, x: number) => edge + 14 * Math.sin(x * 0.006 + 1) + 5 * Math.sin(x * 0.021)

/** Lines of hills further off. `back` is metres behind the far bank, and each is bigger than the one in front of it. */
const RANGES = [
  { back: 950, deep: 330, tall: 165, wave: 0.0052, from: 0.4 },
  { back: 1750, deep: 480, tall: 380, wave: 0.0031, from: 2.2 },
  { back: 2900, deep: 700, tall: 720, wave: 0.0019, from: 4.4 },
  { back: 4300, deep: 900, tall: 1230, wave: 0.0012, from: 1.1 },
] as const

/** How high the land is. */
export const landAt = (x: number, z: number): number => {
  const [near, far] = [bankAt(WATER.near, x), bankAt(WATER.far, x + 300)]
  if (z > near) return WATER.y - 2 + 6 * MathUtils.smoothstep(z, near - 6, near + 24) + bumpy(x, z) * 0.5
  if (z > far) return WATER.y - 4
  const back = far - z
  const ridge = 168 * mound(x, -215, 150) + 74 * mound(x, 15, 120) + 48 * mound(x, 230, 170) + 14
  const hill = ridge * MathUtils.smoothstep(back, 8, 330) * (1 - 0.85 * MathUtils.smoothstep(back, 420, 800))
  const ranges = RANGES.map(({ back: at, deep, tall, wave, from }) => {
    const crest = 0.62 + 0.26 * Math.sin(x * wave + from) + 0.14 * Math.sin(x * wave * 2.7 + from * 3) + 0.06 * Math.sin(x * wave * 7 + from)
    const bend = 120 * Math.sin(x * wave * 0.8 + from * 2)
    return tall * crest * mound(back + bend, at, deep)
  })
  return WATER.y - 2 + 5 * MathUtils.smoothstep(back, 0, 16) + hill + Math.max(...ranges) + bumpy(x, z) * 3.5 * MathUtils.smoothstep(back, 20, 120)
}

const MAP = { front: 20, back: -5600, side: 4800 } as const
const shapeLand = async (across: number, deep: number) => {
  const land = new PlaneGeometry(2, 1, across, deep).rotateX(-Math.PI / 2)
  const [position, uv, wet] = [land.getAttribute('position'), land.getAttribute('uv'), [] as number[]]
  for (let i = 0; i < position.count; i++) {
    const [u, v] = [position.getX(i), 0.5 - position.getZ(i)]
    const [x, z] = [MAP.side * (u * 0.16 + u ** 3 * 0.84), MAP.front + (MAP.back - MAP.front) * (v * 0.2 + v ** 2.4 * 0.8)]
    const y = landAt(x, z)
    position.setXYZ(i, x, y, z)
    uv.setXY(i, x, z)
    const dry = MathUtils.smoothstep(y, WATER.y, WATER.y + 1.6)
    wet.push(...new Color('#6b6a4a').lerp(new Color('#ffffff'), dry).toArray())
    if (i % 400 === 0) await rest()
  }
  land.setAttribute('color', new Float32BufferAttribute(wet, 3))
  land.computeVertexNormals()
  return land
}

/** Long emerald grass. Its shade changes from tuft to tuft, and gusts of wind run over it in paler waves. */
const growGrass = async (): Promise<{ grass: MeshStandardMaterial; wind: { value: number } }> => {
  const turf = await material('turf')
  const grass = new MeshStandardMaterial({ map: turf.map, vertexColors: true, roughness: 1 })
  const wind = { value: 0 }
  patchOne(grass, 'grass', shader => {
    Object.assign(shader.uniforms, { wind })
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
	uniform float wind;
	float tuft( vec2 at ) { return fract( sin( dot( at, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
	float tufts( vec2 at ) {
		vec2 cell = floor( at ), within = fract( at );
		within = within * within * ( 3.0 - 2.0 * within );
		return mix( mix( tuft( cell ), tuft( cell + vec2( 1, 0 ) ), within.x ), mix( tuft( cell + vec2( 0, 1 ) ), tuft( cell + 1.0 ), within.x ), within.y );
	}
	float height( vec2 at, float fade ) { return tufts( at / 38.0 ) * 5.0 + tufts( at / 11.0 ) * 2.2 + ( tufts( at / 5.0 ) * 2.4 + tufts( at / 1.9 ) * 0.9 ) * fade; }
	void main() {`)
      .replace('#include <normal_fragment_maps>', `
	{
		vec3 at = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		float away = length( vViewPosition );
		float fade = 1.0 - smoothstep( 300.0, 1500.0, away );
		float here = height( at.xz, fade );
		float reach = max( 0.5, away * 0.0015 );
		vec2 slope = vec2( height( at.xz + vec2( reach, 0.0 ), fade ) - here, height( at.xz + vec2( 0.0, reach ), fade ) - here ) / reach;
		normal = normalize( normal - ( viewMatrix * vec4( slope.x, 0.0, slope.y, 0.0 ) ).xyz * 0.55 * ( 0.35 + 0.65 * fade ) );
		float blades = luminance( diffuseColor.rgb ) * 5.0;
		float close = 1.0 - smoothstep( 40.0, 130.0, away );
		blades = mix( blades, 0.1 + 0.5 * tufts( at.xz * 2.6 ) * tufts( at.xz * 9.0 ), close );
		float fine = mix( 0.5, tufts( at.xz / 5.0 ) * 0.6 + tufts( at.xz / 1.9 ) * 0.4, fade );
		float lush = clamp( here / 8.6 * 0.5 + ( fine - 0.5 ) * 1.3 + 0.25, 0.0, 1.0 );
		float gust = smoothstep( 0.55, 0.95, tufts( vec2( at.x / 46.0 - wind * 0.33, at.z / 95.0 + wind * 0.07 ) ) ) * fade;
		vec3 green = mix( vec3( 0.0004, 0.014, 0.004 ), vec3( 0.004, 0.082, 0.016 ), lush );
		green = mix( green, vec3( 0.018, 0.125, 0.03 ), gust * 0.5 );
		diffuseColor.rgb = green * vColor.rgb * mix( 1.0, blades, 0.3 * fade );
	}`)
  })
  return { grass, wind }
}

/** Blades of grass on a see-through card. */
const drawTuft = (): CanvasTexture => {
  const [WIDE, TALL] = [512, 256]
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDE, height: TALL })
  const pen = canvas.getContext('2d')!
  const random = dice(77)
  for (let i = 0; i < 95; i++) {
    const [x, tall, lean] = [random.between(70, WIDE - 70), TALL * random.between(0.45, 0.98), random.between(-62, 62)]
    const [thick, shade] = [random.between(3, 6.5), Math.round(random.between(105, 200) + i * 0.5)]
    const fade = pen.createLinearGradient(0, TALL, 0, TALL - tall)
    fade.addColorStop(0, `rgb(${shade * 0.35},${shade * 0.35},${shade * 0.35})`)
    fade.addColorStop(1, `rgb(${shade},${shade},${shade})`)
    pen.fillStyle = fade
    pen.beginPath()
    pen.moveTo(x - thick, TALL)
    pen.quadraticCurveTo(x - thick + lean * 0.2, TALL - tall * 0.6, x + lean, TALL - tall)
    pen.quadraticCurveTo(x + thick + lean * 0.2, TALL - tall * 0.55, x + thick, TALL)
    pen.fill()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** Standing grass on the bank below the mall, which is the only land that is close. It sways with the same wind. */
const plantBlades = async (wind: { value: number }): Promise<InstancedMesh> => {
  const random = dice(140)
  // Three cards that lean outwards, so that they don't look flat from above.
  const cards = [0, 60, 120].map(turn => new PlaneGeometry(1.5, 0.75, 1, 2).translate(0, 0.375, 0).rotateX(MathUtils.degToRad(24)).rotateY(MathUtils.degToRad(turn)))
  const shape = mergeGeometries(cards)
  const normal = shape.getAttribute('normal')
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0)
  const grass = new MeshStandardMaterial({ map: drawTuft(), alphaTest: 0.35, side: DoubleSide, roughness: 1 })
  lightAsLeaves(grass, 512, 256)
  patchOne(grass, 'swaying', shader => {
    Object.assign(shader.uniforms, { wind })
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float wind;\nvoid main() {').replace('#include <begin_vertex>', `#include <begin_vertex>
	{
		vec2 root = instanceMatrix[ 3 ].xz;
		float gust = sin( wind * 1.9 - root.x * 0.13 + root.y * 0.05 ) * 0.6 + sin( wind * 4.3 + root.x * 0.9 + root.y * 1.3 ) * 0.25;
		transformed.xz += vec2( 0.16, 0.05 ) * gust * position.y;
	}`)
  })
  const spots: { place: Matrix4; colour: Color }[] = []
  for (let i = 0; i < 46000; i++) {
    const [x, z] = [(random.roll() - random.roll()) * 190, random.between(-4, WATER.near - 22)]
    const y = landAt(x, z)
    if (y < WATER.y + 0.12) continue
    // Shorter by the water.
    const size = random.between(0.75, 1.45) * MathUtils.clamp((y - WATER.y) / 1.8, 0.45, 1)
    const lush = 0.5 + 0.5 * Math.sin(x * 0.21 + 1.7 * Math.sin(z * 0.13)) * Math.sin(z * 0.17 + 0.6)
    const colour = new Color(0.01, 0.13, 0.028).lerp(new Color(0.05, 0.3, 0.06), lush * 0.7 + random.between(0, 0.3))
    spots.push({ place: matrix({ at: [x, y - 0.06, z], turn: [0, random.between(0, 360), 0], scale: size }), colour })
    if (i % 400 === 0) await rest()
  }
  const blades = new InstancedMesh(shape, grass, spots.length)
  spots.forEach(({ place, colour }, i) => { blades.setMatrixAt(i, place); blades.setColorAt(i, colour) })
  blades.layers.set(DRAWN_ONCE)
  return blades
}

/** The land outside, without its river. `blades` is the grass close by, which reflections can leave out. `rough` is a simple version, for baking light. `blow` moves the wind on. */
export const buildOutlook = async (): Promise<{ outlook: Mesh; blades: InstancedMesh; rough: Mesh; blow(seconds: number): void }> => {
  const { grass, wind } = await growGrass()
  const outlook = new Mesh(await shapeLand(240, 300), grass)
  outlook.receiveShadow = true
  const blades = await plantBlades(wind)
  outlook.add(blades)
  return { outlook, blades, rough: new Mesh(await shapeLand(24, 30), grass), blow(seconds) { wind.value += seconds } }
}
