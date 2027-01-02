import { Box3, Color, Frustum, Matrix4, MeshStandardMaterial, Plane, PlaneGeometry, Vector3, type Camera, type Mesh, type Object3D, type Scene, type Texture, type WebGLRenderer } from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { patch, patchOne } from './light.ts'
import { drawMirrored } from './mirror.ts'

type Mirror = {
  /** The cameras that see the reflection. */
  eyes: readonly Camera[]
  /** The scene's background. */
  sky: Texture | Color
  /** Things it can't reflect, such as water far below it. They aren't drawn twice. */
  unseen: readonly Object3D[]
}
type Parts = readonly [Mesh, ...Mesh[]]

/** Draws what `parts` mirror, just before the first of them is drawn. They all have to lie in `surface`, or close to it. */
const mirrorIn = (scene: Scene, parts: Parts, surface: Plane, { eyes, sky, unseen }: Mirror) => {
  const mirror = new Reflector(new PlaneGeometry(1, 1), { textureWidth: 1024, textureHeight: 576, clipBias: 0.001, multisample: 0 })
  surface.coplanarPoint(mirror.position)
  mirror.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), surface.normal)
  mirror.updateMatrixWorld()
  const { tDiffuse, textureMatrix } = (mirror.material as unknown as { uniforms: { tDiffuse: { value: Texture }; textureMatrix: { value: Matrix4 } } }).uniforms
  const [toMirror, flat] = [new Matrix4(), mirror.matrixWorld.clone().invert()]
  const draw = mirror.onBeforeRender as unknown as (renderer: WebGLRenderer, scene: Scene, camera: Camera) => void
  const [view, covered] = [new Frustum(), new Box3()]
  for (const part of parts) covered.expandByObject(part)
  // The others use the picture that this one draws.
  const [first] = parts
  Object.assign(first, { renderOrder: -1, frustumCulled: false })
  first.onBeforeRender = (renderer, _, camera) => {
    if (!eyes.includes(camera) || !view.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth).intersectsBox(covered)) return
    const hidden = [...parts, ...unseen].filter(part => part.visible)
    for (const part of hidden) part.visible = false
    drawMirrored(scene, { sky, surface }, () => draw.call(mirror, renderer, scene, camera))
    for (const part of hidden) part.visible = true
    toMirror.multiplyMatrices(textureMatrix.value, flat)
  }
  return { mirrored: tDiffuse, toMirror: { value: toMirror } }
}

/** GLSL for where in the scene the pixel being drawn is. */
const SPOT = '( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz'

/** Makes upright glass and polished stone mirror the scene, more so at a low angle. Every part has to lie in `surface`. See-through materials turn into clear glass. */
export const mirrorWall = (scene: Scene, parts: Parts, surface: Plane, mirror: Mirror) => {
  const uniforms = mirrorIn(scene, parts, surface, mirror)
  const [x, y, z] = surface.normal.toArray().map(n => n.toFixed(4))
  for (const material of new Set(parts.map(part => part.material as MeshStandardMaterial))) patchOne(material, 'mirror wall', shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform sampler2D mirrored;\nuniform mat4 toMirror;\nvoid main() {').replace('#include <opaque_fragment>', `
	{
		float ahead = dot( normalize( vViewPosition ), normalize( ( viewMatrix * vec4( ${x}, ${y}, ${z}, 0.0 ) ).xyz ) );
		bool isFront = ${material.transparent} || dot( normalize( vNormal ), ( viewMatrix * vec4( ${x}, ${y}, ${z}, 0.0 ) ).xyz ) > 0.9;
		float seen = ahead > 0.0 && isFront ? 0.05 + 0.95 * pow( 1.0 - ahead, 5.0 ) : 0.0;
		vec4 straight = toMirror * vec4( ${SPOT}, 1.0 );
		vec3 reflected = seen > 0.0 ? texture2D( mirrored, straight.xy / straight.w ).rgb : vec3( 0.0 );
		${material.transparent ? 'outgoingLight = reflected;\n\t\tdiffuseColor.a = 0.04 + seen * 0.9;' : 'outgoingLight = mix( outgoingLight, reflected, seen * 0.8 );'}
	}
	#include <opaque_fragment>`)
  })
}

type Polish = Mirror & {
  /** How much of the floor is under puddles, from 0 to 1. */
  wet: number
  /** How dusty it is, from 0 to 1. */
  dusty: number
}

/** Makes a flat floor mirror the room, more so at a low angle. Dust dulls it in patches, and puddles lie on it. Call it after any baking, because it draws the scene a second time. The floor can be in several parts, at about the same height. */
export const polish = (scene: Scene, parts: Parts, { wet, dusty, ...mirror }: Polish) => {
  const [floor] = parts
  floor.geometry.computeBoundingBox()
  const uniforms = mirrorIn(scene, parts, new Plane(new Vector3(0, 1, 0), -(floor.position.y + floor.geometry.boundingBox!.max.y)), mirror)
  for (const part of parts) patch(part, `polished ${wet} ${dusty}`, shader => {
    Object.assign(shader.uniforms, uniforms)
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
		vec3 floorAt = ${SPOT};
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
