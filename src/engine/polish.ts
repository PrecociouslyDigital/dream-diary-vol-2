import { Color, Matrix4, MeshStandardMaterial, PlaneGeometry, type Camera, type Mesh, type Object3D, type Scene, type Texture, type WebGLRenderer } from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { patch } from './light.ts'

type Polish = {
  /** The camera that sees the reflection. */
  eye: Camera
  /** The scene's background. */
  sky: Texture | Color
  /** Things the floor can't reflect, such as water far below it. They aren't drawn twice. */
  unseen: readonly Object3D[]
  /** How much of the floor is under puddles, from 0 to 1. */
  wet: number
  /** How dusty it is, from 0 to 1. */
  dusty: number
}

/** Makes a flat floor mirror the room, more so at a low angle. Dust dulls it in patches, and puddles lie on it. Call it after any baking, because it draws the scene a second time. The floor can be in several parts, at about the same height. */
export const polish = (scene: Scene, parts: readonly [Mesh, ...Mesh[]], { eye, sky, unseen, wet, dusty }: Polish) => {
  const mirror = new Reflector(new PlaneGeometry(1, 1), { textureWidth: 1024, textureHeight: 576, clipBias: 0.001, multisample: 0 })
  mirror.rotation.x = -Math.PI / 2
  const [floor] = parts
  floor.geometry.computeBoundingBox()
  mirror.position.y = floor.position.y + floor.geometry.boundingBox!.max.y
  mirror.updateMatrixWorld()
  const { tDiffuse, textureMatrix } = (mirror.material as unknown as { uniforms: { tDiffuse: { value: Texture }; textureMatrix: { value: Matrix4 } } }).uniforms
  const [toMirror, flat] = [new Matrix4(), mirror.matrixWorld.clone().invert()]
  const draw = mirror.onBeforeRender as unknown as (renderer: WebGLRenderer, scene: Scene, camera: Camera) => void
  // The others use the picture that this one draws.
  Object.assign(floor, { renderOrder: -1, frustumCulled: false })
  floor.onBeforeRender = (renderer, _, camera) => {
    if (camera !== eye) return
    const hidden = [...parts, ...unseen].filter(part => part.visible)
    for (const part of hidden) part.visible = false
    // The stage draws the sky in its own pass, so the scene has no background at this point.
    const { background } = scene
    scene.background = sky
    draw.call(mirror, renderer, scene, camera)
    scene.background = background
    for (const part of hidden) part.visible = true
    toMirror.multiplyMatrices(textureMatrix.value, flat)
  }
  for (const part of parts) patch(part, `polished ${wet} ${dusty}`, shader => {
    Object.assign(shader.uniforms, { mirrored: tDiffuse, toMirror: { value: toMirror } })
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
	uniform sampler2D mirrored;
	uniform mat4 toMirror;
	float grit( vec2 at ) { return fract( sin( dot( at, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
	float patchy( vec2 at ) {
		vec2 cell = floor( at ), within = fract( at );
		within = within * within * ( 3.0 - 2.0 * within );
		return mix( mix( grit( cell ), grit( cell + vec2( 1, 0 ) ), within.x ), mix( grit( cell + vec2( 0, 1 ) ), grit( cell + 1.0 ), within.x ), within.y );
	}
	void main() {
		vec3 floorAt = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		float dust = ${dusty.toFixed(2)} * smoothstep( 0.25, 0.8, patchy( floorAt.xz * 0.55 ) * 0.5 + patchy( floorAt.xz * 2.1 ) * 0.3 + patchy( floorAt.xz * 9.0 ) * 0.2 );
		float pool = patchy( floorAt.xz * 0.31 + 7.0 ) * 0.7 + patchy( floorAt.xz * 1.3 ) * 0.25 + patchy( floorAt.xz * 5.0 ) * 0.05;
		float puddle = smoothstep( ${(1 - wet).toFixed(3)}, ${(1 - wet + 0.025).toFixed(3)}, pool );`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\tdiffuseColor.rgb = mix( mix( diffuseColor.rgb, vec3( 0.34, 0.32, 0.28 ), dust * 0.4 ), diffuseColor.rgb * 0.5, puddle );')
      .replace('#include <opaque_fragment>', `
	{
		vec3 toEye = normalize( vViewPosition );
		float low = pow( 1.0 - saturate( dot( toEye, normalize( vNormal ) ) ), 5.0 );
		vec4 seen = toMirror * vec4( floorAt, 1.0 );
		vec2 straight = seen.xy / seen.w;
		float blur = mix( 0.002 + 0.012 * dust, 0.0, puddle );
		vec3 sharp = vec3( 0.0 );
		for ( int i = -3; i <= 3; i ++ ) sharp += texture2D( mirrored, straight + vec2( 0.3 * blur * float( ( i * i ) % 3 - 1 ), blur * float( i ) ) ).rgb / 7.0;
		float gloss = mix( 0.75 - 0.55 * dust, 1.0, puddle );
		outgoingLight = mix( outgoingLight, sharp, ( 0.04 + 0.96 * low ) * gloss );
	}
	#include <opaque_fragment>`)
  })
  for (const material of parts.flatMap(part => part.material)) if (material instanceof MeshStandardMaterial) Object.assign(material, { envMapIntensity: 0, roughness: 1 })
}
