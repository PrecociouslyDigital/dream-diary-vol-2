import { CanvasTexture, Color, Float32BufferAttribute, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping } from 'three'
import { material } from '../../engine/assets.ts'
import { dice } from '../../engine/kit.ts'
import { patchOne } from '../../engine/light.ts'
import { rest } from '../../engine/pace.ts'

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

/** How tall the grass is on the near bank, in metres, and how much of the bank its picture covers. */
const BLADES = { tall: 0.5, across: 3.2 } as const
/** How high the grass stands at each spot, from above, in white on black. It repeats. Each streak is a blade that leans over, so it rises from root to tip. */
const drawBlades = (): CanvasTexture => {
  const SIZE = 1024
  const pen = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }).getContext('2d')!
  const random = dice(77)
  pen.fillStyle = '#000'
  pen.fillRect(0, 0, SIZE, SIZE)
  pen.globalCompositeOperation = 'lighten'
  for (let i = 0; i < 9000; i++) {
    const [x, y, way, long, thick, tall] = [random.between(0, SIZE), random.between(0, SIZE), random.between(0, Math.PI * 2), random.between(26, 74), random.between(1.6, 3.4), random.between(110, 255)]
    const [dx, dy] = [Math.cos(way), Math.sin(way)]
    for (const [left, top] of [[0, 0], [x < 80 ? SIZE : x > SIZE - 80 ? -SIZE : 0, 0], [0, y < 80 ? SIZE : y > SIZE - 80 ? -SIZE : 0]] as const) {
      const [rootX, rootY] = [x + left, y + top]
      const rise = pen.createLinearGradient(rootX, rootY, rootX + dx * long, rootY + dy * long)
      rise.addColorStop(0, `rgb(${tall * 0.25},0,0)`)
      rise.addColorStop(0.7, `rgb(${tall * 0.9},0,0)`)
      rise.addColorStop(1, `rgb(${tall},0,0)`)
      pen.fillStyle = rise
      pen.beginPath()
      pen.moveTo(rootX - dy * thick, rootY + dx * thick)
      pen.lineTo(rootX + dx * long, rootY + dy * long)
      pen.lineTo(rootX + dy * thick, rootY - dx * thick)
      pen.fill()
    }
  }
  const blades = new CanvasTexture(pen.canvas)
  blades.wrapS = blades.wrapT = RepeatWrapping
  blades.anisotropy = 8
  return blades
}

/** Long emerald grass. Its shade changes from tuft to tuft, and gusts of wind run over it in paler waves. On the bank below the mall, the shader follows each line of sight down through a layer of blades, so the ground there looks thickly planted without any extra shapes. */
const growGrass = async (): Promise<{ grass: MeshStandardMaterial; wind: { value: number } }> => {
  const turf = await material('turf')
  const grass = new MeshStandardMaterial({ map: turf.map, vertexColors: true, roughness: 1 })
  const [wind, blades] = [{ value: 0 }, { value: drawBlades() }]
  patchOne(grass, 'grass', shader => {
    Object.assign(shader.uniforms, { wind, blades })
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
	uniform float wind;
	uniform sampler2D blades;
	float tuft( vec2 at ) { return fract( sin( dot( at, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
	float tufts( vec2 at ) {
		vec2 cell = floor( at ), within = fract( at );
		within = within * within * ( 3.0 - 2.0 * within );
		return mix( mix( tuft( cell ), tuft( cell + vec2( 1, 0 ) ), within.x ), mix( tuft( cell + vec2( 0, 1 ) ), tuft( cell + 1.0 ), within.x ), within.y );
	}
	float height( vec2 at, float fade ) { return tufts( at / 38.0 ) * 5.0 + tufts( at / 11.0 ) * 2.2 + ( tufts( at / 5.0 ) * 2.4 + tufts( at / 1.9 ) * 0.9 ) * fade; }
	/** The colour of the grass where a line of sight along way enters it at at. */
	vec3 meadow( vec3 at, vec3 way ) {
		vec2 dx = dFdx( at.xz ) / ${BLADES.across.toFixed(2)}, dy = dFdy( at.xz ) / ${BLADES.across.toFixed(2)};
		// The blades bunch up here and there, and some of the bunches are taller.
		float bunch = tufts( at.xz * 0.9 ) * 0.6 + tufts( at.xz * 2.7 ) * 0.4;
		float blow = sin( wind * 1.7 - at.x * 0.11 + at.z * 0.05 + 3.0 * tufts( at.xz * 0.06 ) ) * 0.6 + sin( wind * 3.9 + at.x * 0.7 + at.z * 0.9 ) * 0.2;
		vec2 across = way.xz / max( 0.24, - way.y ) * ${BLADES.tall.toFixed(2)};
		float down = 0.0, standing = 0.0;
		for ( int i = 0; i < 18; i ++ ) {
			down = ( float( i ) + 0.5 ) / 18.0;
			vec2 lean = vec2( 0.2, 0.06 ) * blow * ( 1.0 - down ) * ( 1.0 - down );
			standing = textureGrad( blades, ( at.xz + across * down - lean ) / ${BLADES.across.toFixed(2)}, dx, dy ).r * ( 0.7 + 0.6 * bunch );
			if ( standing > 1.0 - down ) break;
		}
		float up = 1.0 - down;
		float broad = tufts( at.xz / 17.0 ) * 0.6 + tufts( at.xz / 6.0 ) * 0.4;
		vec3 tip = mix( vec3( 0.008, 0.09, 0.014 ), vec3( 0.036, 0.2, 0.028 ), broad * 0.7 + bunch * 0.3 );
		float gust = smoothstep( 0.55, 0.95, tufts( vec2( at.x / 26.0 - wind * 0.5, at.z / 40.0 + wind * 0.1 ) ) );
		tip = mix( tip, tip * 1.3 + vec3( 0.003, 0.014, 0.003 ), gust );
		return mix( vec3( 0.0004, 0.006, 0.002 ), tip, smoothstep( 0.15, 0.95, up ) * ( 0.7 + 0.6 * bunch ) );
	}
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
		float fine = mix( 0.5, tufts( at.xz / 5.0 ) * 0.6 + tufts( at.xz / 1.9 ) * 0.4, fade );
		float lush = clamp( here / 8.6 * 0.5 + ( fine - 0.5 ) * 1.3 + 0.25, 0.0, 1.0 );
		float gust = smoothstep( 0.55, 0.95, tufts( vec2( at.x / 46.0 - wind * 0.33, at.z / 95.0 + wind * 0.07 ) ) ) * fade;
		vec3 green = mix( vec3( 0.0004, 0.014, 0.004 ), vec3( 0.004, 0.082, 0.016 ), lush );
		green = mix( green, vec3( 0.018, 0.125, 0.03 ), gust * 0.5 );
		diffuseColor.rgb = isNearBank ? meadow( at, normalize( at - cameraPosition ) ) : green * mix( 1.0, shade, 0.3 * fade );
		diffuseColor.rgb *= vColor.rgb;
	}`)
      // At a low angle, the sky would leave a pale sheen on it.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\tif ( isNearBank ) { reflectedLight.directSpecular *= 0.0; reflectedLight.indirectSpecular *= 0.1; }')
  })
  return { grass, wind }
}

/** The land outside, without its river. `rough` is a simple version, for baking light. `blow` moves the wind on. */
export const buildOutlook = async (): Promise<{ outlook: Mesh; rough: Mesh; blow(seconds: number): void }> => {
  const { grass, wind } = await growGrass()
  const outlook = new Mesh(await shapeLand(240, 300), grass)
  outlook.receiveShadow = true
  return { outlook, rough: new Mesh(await shapeLand(24, 30), grass), blow(seconds) { wind.value += seconds } }
}
