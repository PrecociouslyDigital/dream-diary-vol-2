import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, MeshStandardMaterial, Sphere, SRGBColorSpace, Vector3 } from 'three'
import { material } from '../../engine/assets.ts'
import { dice } from '../../engine/kit.ts'
import { patchOne } from '../../engine/light.ts'
import { rest } from '../../engine/pace.ts'
import { DRAWN_ONCE } from '../../engine/stage.ts'
import { landAt, WATER } from './land.ts'

type Uniform<T> = { value: T }

/** GLSL shared by the lawn, the blades and the clumps, so that they match where they meet. */
const SHADES = `
	uniform float wind;
	float tuft( vec2 at ) { return fract( sin( dot( at, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
	float tufts( vec2 at ) {
		vec2 cell = floor( at ), within = fract( at );
		within = within * within * ( 3.0 - 2.0 * within );
		return mix( mix( tuft( cell ), tuft( cell + vec2( 1, 0 ) ), within.x ), mix( tuft( cell + vec2( 0, 1 ) ), tuft( cell + 1.0 ), within.x ), within.y );
	}
	float height( vec2 at, float fade ) { return tufts( at / 38.0 ) * 5.0 + tufts( at / 11.0 ) * 2.2 + ( tufts( at / 5.0 ) * 2.4 + tufts( at / 1.9 ) * 0.9 ) * fade; }
	float bunches( vec2 at ) { return tufts( at * 0.9 ) * 0.6 + tufts( at * 2.7 ) * 0.4; }
	float gusts( vec2 at ) { return smoothstep( 0.55, 0.95, tufts( vec2( at.x / 26.0 - wind * 0.5, at.y / 40.0 + wind * 0.1 ) ) ); }
	float sway( vec2 at ) { return sin( wind * 1.7 - at.x * 0.11 + at.y * 0.05 + 3.0 * tufts( at * 0.06 ) ) * 0.6 + sin( wind * 3.9 + at.x * 0.7 + at.y * 0.9 ) * 0.2; }
	vec3 tipAt( vec2 at ) {
		float broad = tufts( at / 17.0 ) * 0.6 + tufts( at / 6.0 ) * 0.4;
		vec3 tip = mix( vec3( 0.008, 0.09, 0.014 ), vec3( 0.036, 0.2, 0.028 ), broad * 0.7 + bunches( at ) * 0.3 );
		return mix( tip, tip * 1.3 + vec3( 0.003, 0.014, 0.003 ), gusts( at ) );
	}
	vec3 hillAt( vec2 at, float fade ) {
		float fine = mix( 0.5, tufts( at / 5.0 ) * 0.6 + tufts( at / 1.9 ) * 0.4, fade );
		float lush = clamp( height( at, fade ) / 8.6 * 0.5 + ( fine - 0.5 ) * 1.3 + 0.25, 0.0, 1.0 );
		float gust = smoothstep( 0.55, 0.95, tufts( vec2( at.x / 46.0 - wind * 0.33, at.y / 95.0 + wind * 0.07 ) ) ) * fade;
		return mix( mix( vec3( 0.0004, 0.014, 0.004 ), vec3( 0.004, 0.082, 0.016 ), lush ), vec3( 0.018, 0.125, 0.03 ), gust * 0.5 );
	}`

/** The grass painted on the ground. On the near bank it is only the dark gaps between the blades. */
export const growLawn = async (wind: Uniform<number>): Promise<MeshStandardMaterial> => {
  const turf = await material('turf')
  const grass = new MeshStandardMaterial({ map: turf.map, vertexColors: true, roughness: 1 })
  patchOne(grass, 'grass', shader => {
    Object.assign(shader.uniforms, { wind })
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${SHADES}
	void main() {`)
      .replace('#include <normal_fragment_maps>', `
	bool isNearBank;
	{
		vec3 at = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		float away = length( vViewPosition );
		isNearBank = at.z > ${(WATER.near - 40).toFixed(1)};
		float fade = 1.0 - smoothstep( 300.0, 1500.0, away );
		float here = height( at.xz, fade );
		float reach = max( 0.5, away * 0.0015 );
		vec2 slope = vec2( height( at.xz + vec2( reach, 0.0 ), fade ) - here, height( at.xz + vec2( 0.0, reach ), fade ) - here ) / reach;
		normal = normalize( normal - ( viewMatrix * vec4( slope.x, 0.0, slope.y, 0.0 ) ).xyz * ( isNearBank ? 0.12 : 0.55 ) * ( 0.35 + 0.65 * fade ) );
		float shade = luminance( diffuseColor.rgb ) * 5.0;
		diffuseColor.rgb = isNearBank ? tipAt( at.xz ) * 0.3 : hillAt( at.xz, fade ) * mix( 1.0, shade, 0.3 * fade );
		diffuseColor.rgb *= vColor.rgb;
	}`)
      // Stops the sky leaving a pale sheen at low angles.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.directSpecular *= isNearBank ? 0.0 : 0.5;\n\treflectedLight.indirectSpecular *= isNearBank ? 0.1 : 0.45;')
  })
  return grass
}

/** Plants copies of `shape` in a grid of squares, so that squares out of view aren't drawn. A plant taller than `tall` may vanish at the edge of the view. */
const plantSquares = async (shape: BufferGeometry, paint: MeshStandardMaterial, { square, left, right, back, front, tall }: { square: number; left: number; right: number; back: number; front: number; tall: number }, plantsIn: (x: number, z: number) => readonly Plant[]): Promise<Group> => {
  const group = new Group()
  for (let x = left; x < right; x += square) for (let z = back; z < front; z += square) {
    const plants = plantsIn(x, z)
    await rest()
    if (plants.length === 0) continue
    const geometry = new InstancedBufferGeometry()
    geometry.index = shape.index
    for (const [name, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(name, attribute)
    geometry.setAttribute('root', new InstancedBufferAttribute(new Float32Array(plants.flatMap(plant => plant.root)), 3))
    geometry.setAttribute('build', new InstancedBufferAttribute(new Float32Array(plants.flatMap(plant => plant.build)), 4))
    geometry.instanceCount = plants.length
    const heights = plants.map(plant => plant.root[1])
    const [low, high] = [Math.min(...heights), Math.max(...heights) + tall]
    geometry.boundingSphere = new Sphere(new Vector3(x + square / 2, (low + high) / 2, z + square / 2), Math.hypot(square / 2 + tall, (high - low) / 2, square / 2 + tall))
    const mesh = new Mesh(geometry, paint)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}
/** What `build` means depends on the shader. */
type Plant = { root: readonly [number, number, number]; build: readonly [number, number, number, number] }

/** One blade. Its x is the side, from -1 to 1. Its y is the height, from 0 to 1. */
const BLADE = new BufferGeometry()
  .setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -0.8, 0.5, 0, 0.8, 0.5, 0, 0, 1, 0]), 3))
  .setAttribute('normal', new BufferAttribute(new Float32Array(15).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3))
  .setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4])
/** There are `blades` per square metre up to `from` metres from the railing. Past that they get sparser and wider, so that the grass looks just as thick. */
const THICK = { blades: 60, from: 22, wide: 0.02 } as const

/** Real blades of grass on the near bank. */
export const plantBlades = (wind: Uniform<number>): Promise<Group> => {
  const grass = new MeshStandardMaterial({ roughness: 1, side: DoubleSide })
  patchOne(grass, 'blades', shader => {
    Object.assign(shader.uniforms, { wind })
    shader.vertexShader = shader.vertexShader.replace('void main() {', `${SHADES}
	attribute vec3 root;
	attribute vec4 build;
	varying float vUp;
	varying vec3 vTip;
	void main() {`).replace('#include <beginnormal_vertex>', `
	float up = position.y, turn = build.x, lush = tufts( root.xz * 0.45 + 40.0 ), tall = build.y * ( 0.55 + 0.9 * lush ), wide = build.z;
	vec2 facing = vec2( cos( turn ), sin( turn ) );
	vec2 bend = facing * build.w + vec2( 0.24, 0.07 ) * ( sway( root.xz ) + gusts( root.xz ) * 1.2 );
	float bowed = min( dot( bend, bend ), 1.0 );
	vec3 spine = root + vec3( bend.x * up * up, up - 0.4 * bowed * up * up, bend.y * up * up ) * tall;
	vec3 along = normalize( vec3( bend.x * up * 2.0, 1.0 - 0.8 * bowed * up, bend.y * up * 2.0 ) );
	vec3 toEye = cameraPosition - spine;
	float away = length( toEye );
	// A blade thinner than a pixel would flicker in and out.
	vec3 side = normalize( cross( along, toEye ) );
	float showing = 0.45 + 0.55 * abs( dot( vec3( facing.x, 0.0, facing.y ), toEye / away ) );
	float pixel = 2.0 * away / ( projectionMatrix[ 1 ][ 1 ] * 1000.0 );
	vec3 blade = spine + side * position.x * max( wide * showing, pixel * 0.6 );
	// Far blades look more alike, so that they don't sparkle as they move.
	float unlike = mix( 1.0, 0.35, smoothstep( 22.0, 60.0, away ) );
	vec3 face = normalize( vec3( facing.x, 0.0, facing.y ) - along * dot( vec3( facing.x, 0.0, facing.y ), along ) );
	face *= dot( face, toEye ) < 0.0 ? - 1.0 : 1.0;
	vec3 objectNormal = normalize( vec3( 0.0, 0.75, 0.0 ) + face * 0.75 * unlike );
	vUp = up;
	vTip = tipAt( root.xz ) * ( 0.41 + 0.3 * lush + 0.3 * unlike * ( fract( turn * 17.3 ) - 0.5 ) );`).replace('#include <begin_vertex>', 'vec3 transformed = blade;')
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float vUp;\n\tvarying vec3 vTip;\n\tvoid main() {')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix( vec3( 0.0006, 0.009, 0.003 ), vTip, smoothstep( 0.1, 1.0, vUp ) ) * ( 1.0 + 0.4 * vUp );')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\n\tvec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.indirectSpecular *= 0.1;')
  })
  const random = dice(214)
  return plantSquares(BLADE, grass, { square: 10, left: -170, right: 170, back: WATER.near - 20, front: -4, tall: 1.3 }, (left, back) => {
    const away = Math.hypot(Math.max(0, Math.abs(left + 5) - 24), back + 5, 16)
    const sparser = (THICK.from / away) ** 1.3
    return Array.from({ length: Math.round(THICK.blades * 100 * Math.min(1, sparser)) }, (): Plant | undefined => {
      const [x, z] = [left + random.roll() * 10, back + random.roll() * 10]
      const y = landAt(x, z)
      if (y < WATER.y - 0.3 || z > -4) return undefined
      return { root: [x, y - 0.03, z], build: [random.between(0, Math.PI * 2), random.between(0.35, 0.85) * MathUtils.clamp((y - WATER.y) / 1.2, 0.6, 1), THICK.wide * random.between(0.7, 1.3) * Math.max(1, sparser ** -0.7), random.between(0.15, 0.7)] }
    }).filter(plant => plant !== undefined)
  }).then(group => {
    group.traverse(part => part.layers.set(DRAWN_ONCE))
    return group
  })
}

const CLUMP = { wide: 256, tall: 128 } as const
/** A clump of long grass seen from the side, in greys for the shader to tint. */
const drawClump = (): CanvasTexture => {
  const pen = Object.assign(document.createElement('canvas'), { width: CLUMP.wide, height: CLUMP.tall }).getContext('2d')!
  const random = dice(91)
  for (let i = 0; i < 46; i++) {
    const across = random.between(-1, 1)
    const [x, lean, long] = [CLUMP.wide * (0.5 + across * 0.3), across * 42 + random.between(-14, 14), CLUMP.tall * random.between(0.4, 0.98) * (1 - 0.3 * across ** 2)]
    const shade = random.between(0.65, 1)
    const rise = pen.createLinearGradient(0, CLUMP.tall, 0, CLUMP.tall - long)
    rise.addColorStop(0, `rgb(${Array(3).fill(70 * shade).join()})`)
    rise.addColorStop(1, `rgb(${Array(3).fill(255 * shade).join()})`)
    pen.fillStyle = rise
    pen.beginPath()
    pen.moveTo(x - 7, CLUMP.tall)
    pen.quadraticCurveTo(x - 5, CLUMP.tall - long * 0.6, x + lean, CLUMP.tall - long)
    pen.quadraticCurveTo(x + 6, CLUMP.tall - long * 0.6, x + 7, CLUMP.tall)
    pen.fill()
  }
  const clump = new CanvasTexture(pen.canvas)
  clump.colorSpace = SRGBColorSpace
  return clump
}

/** Clumps of long grass on the hill across the river. Nobody gets close to them, so each one is a flat card that faces the mall. */
export const plantClumps = (wind: Uniform<number>): Promise<Group> => {
  const grass = new MeshStandardMaterial({ map: drawClump(), alphaTest: 0.3, roughness: 1, side: DoubleSide })
  patchOne(grass, 'clumps', shader => {
    Object.assign(shader.uniforms, { wind })
    shader.vertexShader = shader.vertexShader.replace('void main() {', `${SHADES}
	attribute vec3 root;
	attribute vec4 build;
	varying vec3 vGreen;
	void main() {`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( vec3( build.x, 1.0, build.y ) );\n\tvGreen = hillAt( root.xz, 1.0 );')
      .replace('#include <begin_vertex>', 'vec3 transformed = root + vec3( position.x * build.z * build.w + sway( root.xz ) * 0.25 * position.y, position.y * build.z, 0.0 );')
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vGreen;\n\tvoid main() {')
      .replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb = vGreen * ( 0.62 + 1.35 * diffuseColor.r );')
      // Otherwise the back of each card is lit as if it faced the other way.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\n\tvec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.directSpecular *= 0.5;\n\treflectedLight.indirectSpecular *= 0.45;')
  })
  const random = dice(305)
  const card = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3))
    .setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3))
    .setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2))
    .setIndex([0, 1, 2, 0, 2, 3])
  return plantSquares(card, grass, { square: 60, left: -660, right: 540, back: WATER.far - 440, front: WATER.far + 20, tall: 3 }, (left, back) => {
    const away = Math.hypot(left + 30, back)
    return Array.from({ length: Math.round(1500 * (WATER.far / away) ** 2) }, (): Plant | undefined => {
      const [x, z] = [left + random.roll() * 60, back + random.roll() * 60]
      const y = landAt(x, z)
      if (y < WATER.y + 0.3) return undefined
      const slope = [(landAt(x - 2, z) - landAt(x + 2, z)) / 4, (landAt(x, z - 2) - landAt(x, z + 2)) / 4] as const
      return { root: [x, y - 0.15, z], build: [...slope, random.between(0.8, 1.7), random.between(1.4, 2.2)] }
    }).filter(plant => plant !== undefined)
  })
}
