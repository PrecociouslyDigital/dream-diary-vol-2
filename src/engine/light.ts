import { CubeCamera, DirectionalLight, HalfFloatType, Mesh, MeshPhongMaterial, MeshStandardMaterial, PMREMGenerator, ShaderChunk, WebGLCubeRenderTarget, type LightShadow, type Material, type Object3D, type Scene } from 'three'
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js'
import type { Metres } from './dream.ts'
import type { Stage } from './stage.ts'

type Room = {
  centre: Metres; size: Metres; probes: Metres; bounces: number
  /** Small or intricate props, which the bake leaves out. It draws the scene thousands of times. */
  details: readonly Object3D[]
  /** Simple shapes that only the bake sees, in place of the details that block light. */
  standIns?: Object3D
}

const PROBES_AT_ONCE = 12
const rest = () => new Promise(resolve => setTimeout(resolve))

/** Lets everything that glows in the scene light everything else. It works in small bites, so another scene can play meanwhile. */
export const bakeLight = async ({ renderer }: Stage, scene: Scene, { details, standIns, ...room }: Room) => {
  const grid = new LightProbeGridWebGL(...room.size, ...room.probes)
  grid.position.set(...room.centre)
  scene.add(grid)
  // Nothing moves during the bake, so each light only needs to draw its shadows once.
  const shadows: LightShadow[] = []
  scene.traverse(part => { if (part instanceof DirectionalLight && part.castShadow) shadows.push(part.shadow) })
  for (const shadow of shadows) { shadow.autoUpdate = false; shadow.needsUpdate = true }
  const total = room.probes[0] * room.probes[1] * room.probes[2]
  for (let pass = 0; pass <= room.bounces; pass++) for (let start = 0; start < total; start += PROBES_AT_ONCE) {
    const shown = details.filter(d => d.visible)
    for (const detail of shown) detail.visible = false
    if (standIns) scene.add(standIns)
    grid.bake(renderer, scene, { pass, start, count: Math.min(PROBES_AT_ONCE, total - start), cubemapSize: 8, near: 0.03, far: 60 })
    for (const detail of shown) detail.visible = true
    if (standIns) scene.remove(standIns)
    await rest()
  }
  for (const shadow of shadows) shadow.autoUpdate = true
}

/** The sun is out beyond `outer` metres from a spot, and has faded to nothing by `inner`. */
type Shade = { x: number; z: number; inner: number; outer: number }

const swap = (text: string, from: RegExp, to: string) => {
  if (!from.test(text)) throw new Error(`three.js has changed its lights: ${from}`)
  return text.replace(from, to)
}

/**
 * Fades the sun and the baked light from place to place. Plain three.js leaves a hard edge between two bakes.
 * Here a later bake fades in over `metres` from its edges, on top of the ones before it.
 */
export const blendLight = (scene: Scene, metres: number, { x, z, inner, outer }: Shade) => {
  const number = (n: number) => n.toFixed(3)
  const sunny = swap(ShaderChunk.lights_fragment_begin, /getDirectionalLightInfo\( directionalLight, directLight \);/, `$&
		directLight.color *= smoothstep( ${number(inner)}, ${number(outer)}, distance( litSpot.xz, vec2( ${number(x)}, ${number(z)} ) ) );`)
  const blended = swap(sunny, /int probeGrid = - 1;[\s\S]*?#pragma unroll_loop_end[\s\S]*?#pragma unroll_loop_end/, `
		vec3 bakedLight = vec3( 0.0 );
		float isBaked = 0.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_LIGHT_PROBE_GRIDS; i ++ ) {
			if ( isInsideLightProbeGrid( probeWorldPos, probeWorldNormal, probesMin[ i ], probesMax[ i ], probesResolution[ i ] ) ) {
				vec2 inset = min( probeWorldPos.xz - probesMin[ i ].xz, probesMax[ i ].xz - probeWorldPos.xz );
				float cover = max( 1.0 - isBaked, smoothstep( 0.0, ${number(metres)}, min( inset.x, inset.y ) ) );
				bakedLight = mix( bakedLight, getLightProbeGridIrradiance( probesSH[ i ], probesMin[ i ], probesMax[ i ], probesResolution[ i ], probeWorldPos, probeWorldNormal ), cover );
				isBaked = 1.0;
			}
		}
		#pragma unroll_loop_end
		irradiance += bakedLight;`)
  const lights = `vec3 litSpot = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;\n${blended}`
  const done = new Set<Material>()
  scene.traverse(part => {
    if (!(part instanceof Mesh)) return
    for (const material of [part.material].flat() as Material[]) {
      if (done.has(material) || !(material instanceof MeshStandardMaterial || material instanceof MeshPhongMaterial)) continue
      done.add(material)
      const [before, key] = [material.onBeforeCompile, `${material.customProgramCacheKey()} blended`]
      material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer)
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', lights)
      }
      material.customProgramCacheKey = () => key
      material.needsUpdate = true
    }
  })
}

/** Lets shiny things reflect the scene, as seen from one spot. */
export const captureReflections = ({ renderer }: Stage, scene: Scene, from: Metres, strength: number) => {
  const target = new WebGLCubeRenderTarget(256, { type: HalfFloatType })
  const eye = new CubeCamera(0.05, 100, target)
  eye.position.set(...from)
  eye.update(renderer, scene)
  const blur = new PMREMGenerator(renderer)
  scene.environment = blur.fromCubemap(target.texture).texture
  scene.environmentIntensity = strength
  blur.dispose()
  target.dispose()
}
