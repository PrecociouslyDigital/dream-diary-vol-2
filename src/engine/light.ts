import { CubeCamera, DirectionalLight, HalfFloatType, Mesh, MeshPhongMaterial, MeshStandardMaterial, PerspectiveCamera, PMREMGenerator, ShaderChunk, WebGLCubeRenderTarget, WebGLRenderTarget, type LightShadow, type Material, type Object3D, type Scene, type Texture } from 'three'
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js'
import type { Metres } from './dream.ts'
import { rest } from './pace.ts'
import type { Stage } from './stage.ts'

type Room = {
  centre: Metres; size: Metres; probes: Metres; bounces: number
  /** Small or intricate props, which the bake leaves out. It draws the scene thousands of times. */
  details: readonly Object3D[]
  /** Simple shapes that only the bake sees, in place of the details that block light. */
  standIns?: Object3D
}

const PROBES_AT_ONCE = 3

/** Lets everything that glows in the scene light everything else. It works in small bites, so another scene can play meanwhile. */
export const bakeLight = async (stage: Stage, scene: Scene, { details, standIns, ...room }: Room) => {
  const { renderer } = stage
  const grid = new LightProbeGridWebGL(...room.size, ...room.probes)
  grid.position.set(...room.centre)
  scene.add(grid)
  // Nothing moves during the bake, so each light only needs to draw its shadows once.
  const shadows: LightShadow[] = []
  scene.traverse(part => { if (part instanceof DirectionalLight && part.castShadow) shadows.push(part.shadow) })
  for (const shadow of shadows) { shadow.autoUpdate = false; shadow.needsUpdate = true }
  const total = room.probes[0] * room.probes[1] * room.probes[2]
  for (let pass = 0; pass <= room.bounces; pass++) {
    // The light from the last pass changes the shaders.
    await stage.compile(scene, { except: details })
    for (let start = 0; start < total; start += PROBES_AT_ONCE) {
      const shown = details.filter(d => d.visible)
      for (const detail of shown) detail.visible = false
      if (standIns) scene.add(standIns)
      grid.bake(renderer, scene, { pass, start, count: Math.min(PROBES_AT_ONCE, total - start), cubemapSize: 8, near: 0.03, far: 60 })
      for (const detail of shown) detail.visible = true
      if (standIns) scene.remove(standIns)
      await rest()
    }
  }
  for (const shadow of shadows) shadow.autoUpdate = true
}

type Fade = { from: number; to: number }
/** `sun` and `baked` are metres from the centre. The sun fades in across the first, and the circle's baked light fades out across the second. */
type Circle = {
  x: number; z: number; sun: Fade; baked: Fade
  /** Positions along x. The sun fades out between them. Past `to`, the baked light stops changing. */
  deep: Fade
}

const swap = (text: string, from: RegExp, to: string) => {
  if (!from.test(text)) throw new Error(`three.js has changed its lights: ${from}`)
  return text.replace(from, to)
}

/**
 * Lights a circle the same from every side, and blends it into its surroundings.
 *
 * Expects two bakes: first the surroundings, then a strip running along +x from the centre of the circle.
 * The rest of the circle reuses the strip's light, rotated around the centre. The sun is rotated too.
 */
export const blendLight = (scene: Scene, { x, z, sun, baked, deep }: Circle) => {
  const number = (n: number) => n.toFixed(3)
  const sunny = swap(ShaderChunk.lights_fragment_begin, /getDirectionalLightInfo\( directionalLight, directLight \);/, `$&
		directLight.direction = turn( directLight.direction, viewMatrix[ 1 ].xyz, circleAngle );
		directLight.color *= smoothstep( ${number(sun.from)}, ${number(sun.to)}, circleOut ) * ( 1.0 - smoothstep( ${number(deep.from)}, ${number(deep.to)}, litSpot.x + ${number(x)} ) );
		directLight.visible = directLight.visible && directLight.color != vec3( 0.0 );`)
  const blended = swap(sunny, /int probeGrid = - 1;[\s\S]*?#pragma unroll_loop_end[\s\S]*?#pragma unroll_loop_end/, `
		float inCircle = 1.0 - smoothstep( ${number(baked.from)}, ${number(baked.to)}, circleOut );
		vec3 onStrip = vec3( ${number(x)} + circleOut, probeWorldPos.y, ${number(z)} );
		vec3 facing = turn( probeWorldNormal, vec3( 0.0, 1.0, 0.0 ), - circleAngle );
		vec3 nearSpot = vec3( min( probeWorldPos.x, ${number(deep.to)} ), probeWorldPos.yz );
		vec3 bakedLight = vec3( 0.0 );
		float isBaked = 0.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_LIGHT_PROBE_GRIDS; i ++ ) {
			if ( UNROLLED_LOOP_INDEX == 0 && inCircle < 1.0 && isInsideLightProbeGrid( nearSpot, probeWorldNormal, probesMin[ i ], probesMax[ i ], probesResolution[ i ] ) ) {
				bakedLight = getLightProbeGridIrradiance( probesSH[ i ], probesMin[ i ], probesMax[ i ], probesResolution[ i ], nearSpot, probeWorldNormal );
				isBaked = 1.0;
			}
			if ( UNROLLED_LOOP_INDEX == 1 && ( isBaked == 0.0 || inCircle > 0.0 ) ) {
				bakedLight = mix( bakedLight, getLightProbeGridIrradiance( probesSH[ i ], probesMin[ i ], probesMax[ i ], probesResolution[ i ], onStrip, facing ), max( 1.0 - isBaked, inCircle ) );
			}
		}
		#pragma unroll_loop_end
		irradiance += bakedLight;`)
  const lights = `
	vec3 litSpot = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz - vec3( ${number(x)}, 0.0, ${number(z)} );
	float circleOut = length( litSpot.xz );
	float circleAngle = circleOut < 0.01 ? 0.0 : atan( - litSpot.z, litSpot.x );
	${blended}`
  const turn = `
	vec3 turn( vec3 way, vec3 axis, float angle ) {
		return way * cos( angle ) + cross( axis, way ) * sin( angle ) + axis * dot( axis, way ) * ( 1.0 - cos( angle ) );
	}
	void main() {`
  // Anything fully in the fog skips lighting.
  const hazy = `${turn}
		#if defined( USE_FOG ) && ! defined( FOG_EXP2 )
			if ( vFogDepth > fogFar ) {
				gl_FragColor = vec4( fogColor, 1.0 );
				return;
			}
		#endif`
  const done = new Set<Material>()
  scene.traverse(part => {
    if (!(part instanceof Mesh)) return
    for (const material of [part.material].flat() as Material[]) {
      if (done.has(material) || !(material instanceof MeshStandardMaterial || material instanceof MeshPhongMaterial)) continue
      done.add(material)
      const isSolid = !material.transparent && material.alphaTest === 0
      const [before, key] = [material.onBeforeCompile, `${material.customProgramCacheKey()} blended ${isSolid}`]
      material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer)
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', isSolid ? hazy : turn).replace('#include <lights_fragment_begin>', lights)
      }
      material.customProgramCacheKey = () => key
      material.needsUpdate = true
    }
  })
}

/**
 * Gives every copy of a repeating scene the shadows of the first copy, so that one shadow map covers all of them.
 * Each copy has to be moved into place by its own group, with nothing inside it moved or turned.
 */
export const shareShadows = (copies: readonly Object3D[], first: Metres) => {
  const shared = swap(ShaderChunk.shadowmap_vertex, /shadowWorldPosition = worldPosition \+ vec4\( shadowWorldNormal \* directionalLightShadows/,
    `shadowWorldPosition = worldPosition + vec4( vec3( ${first.map(n => n.toFixed(3)).join()} ) - modelMatrix[ 3 ].xyz, 0 ) + vec4( shadowWorldNormal * directionalLightShadows`)
  const done = new Set<Material>()
  for (const copy of copies) copy.traverse(part => {
    if (!(part instanceof Mesh)) return
    for (const material of [part.material].flat() as Material[]) {
      if (done.has(material)) continue
      done.add(material)
      const [before, key] = [material.onBeforeCompile, `${material.customProgramCacheKey()} shared shadows`]
      material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer)
        shader.vertexShader = shader.vertexShader.replace('#include <shadowmap_vertex>', shared)
      }
      material.customProgramCacheKey = () => key
      material.needsUpdate = true
    }
  })
}

/** Draws a scene's shadows now and never again. Use it when nothing that casts a shadow moves, and hide things freely afterwards. */
export const castOnce = async (stage: Stage, scene: Scene, light: DirectionalLight) => {
  await stage.send({ scene })
  const { renderer } = stage
  light.shadow.autoUpdate = false
  light.shadow.needsUpdate = true
  const [target, blind] = [new WebGLRenderTarget(1, 1), new PerspectiveCamera(1, 1, 0.01, 0.02)]
  blind.position.y = -1000
  blind.updateMatrixWorld()
  renderer.shadowMap.needsUpdate = true
  renderer.setRenderTarget(target)
  renderer.render(scene, blind)
  renderer.setRenderTarget(null)
  target.dispose()
}

/** What shiny things at one spot in the scene would reflect. */
export const reflectionsAt = async (stage: Stage, scene: Scene, from: Metres): Promise<Texture> => {
  await stage.send({ scene })
  const { renderer } = stage
  const target = new WebGLCubeRenderTarget(256, { type: HalfFloatType })
  const eye = new CubeCamera(0.05, 100, target)
  eye.position.set(...from)
  // Playing a scene turns this off, and the cube needs it on.
  const { autoClear } = renderer
  renderer.autoClear = true
  eye.update(renderer, scene)
  renderer.autoClear = autoClear
  const blur = new PMREMGenerator(renderer)
  const { texture } = blur.fromCubemap(target.texture)
  blur.dispose()
  target.dispose()
  return texture
}

/** Lets shiny things reflect the scene, as seen from one spot. */
export const captureReflections = async (stage: Stage, scene: Scene, from: Metres, strength: number) => {
  scene.environment = await reflectionsAt(stage, scene, from)
  scene.environmentIntensity = strength
}
