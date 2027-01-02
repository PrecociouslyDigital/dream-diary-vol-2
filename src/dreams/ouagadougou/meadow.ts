import { MeshStandardMaterial, type Texture } from 'three'
import { patchOne } from '../../engine/light.ts'

/** Rough grass for the valley's sides. `turf` is projected from three sides and at three sizes, so that it neither stretches on slopes nor visibly repeats. Vertex colours tint it. The mesh must not be moved or turned. */
export const meadow = (turf: Texture): MeshStandardMaterial => {
  const grass = new MeshStandardMaterial({ map: turf, vertexColors: true, roughness: 1, envMapIntensity: 0.25 })
  patchOne(grass, 'meadow', shader => {
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 turfAt;\nvarying vec3 turfOut;\nvoid main() {\n\tturfAt = position;\n\tturfOut = normal;')
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
	varying vec3 turfAt;
	varying vec3 turfOut;
	float turfShade( vec3 share, float metres ) {
		vec3 at = turfAt / metres;
		return luminance( texture2D( map, at.zy ).rgb * share.x + texture2D( map, at.xz ).rgb * share.y + texture2D( map, at.xy ).rgb * share.z );
	}
	void main() {`).replace('#include <map_fragment>', `
	vec3 share = pow( abs( normalize( turfOut ) ), vec3( 4.0 ) );
	share /= share.x + share.y + share.z;
	float turfUsual = textureLod( map, vec2( 0.5 ), 12.0 ).g * 0.8 + 0.01;
	float turfHigh = ( turfShade( share, 4.3 ) * 0.35 + turfShade( share, 23.0 ) * 0.35 + turfShade( share, 131.0 ) * 0.3 ) / turfUsual;
	diffuseColor.rgb *= clamp( turfHigh * turfHigh, 0.25, 2.4 );`).replace('#include <normal_fragment_maps>', `
	{
		// Paler grass stands higher.
		vec3 alongX = dFdx( - vViewPosition ), alongY = dFdy( - vViewPosition );
		float tall = turfHigh * min( 1.6, length( vViewPosition ) * 0.004 );
		vec3 r1 = cross( alongY, normal ), r2 = cross( normal, alongX );
		float area = dot( alongX, r1 );
		normal = normalize( abs( area ) * normal - sign( area ) * ( dFdx( tall ) * r1 + dFdy( tall ) * r2 ) );
	}`)
  })
  return grass
}
