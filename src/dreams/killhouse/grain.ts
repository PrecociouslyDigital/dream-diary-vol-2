import { Color, type MeshStandardMaterial } from 'three'
import { patchOne } from '../../engine/light.ts'

const vec3 = (colour: Color) => `vec3( ${colour.toArray().map(n => n.toFixed(4)).join()} )`

/** `wide` is the thickness of a growth ring and `wander` is how uneven the log is. `knots` is the chance of a knot in each patch of wood. */
type Grain = { early: Color; late: Color; wide: number; wander: number; knots: number }

/**
 * Draws growth rings over a wood material, changing it. The rings make long arches that never repeat.
 * The grain runs along u, and UVs have to be in metres.
 */
export const growRings = (wood: MeshStandardMaterial, { early, late, wide, wander, knots }: Grain) => {
  const metres = 1 / wood.map!.repeat.x
  patchOne(wood, `rings ${wide} ${wander} ${knots}`, shader => {
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
	vec2 ringHash( vec2 at ) {
		vec3 p = fract( vec3( at.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
		p += dot( p, p.yzx + 33.33 );
		return fract( ( p.xx + p.yz ) * p.zy );
	}
	float ringNoise( vec2 at ) {
		vec2 cell = floor( at ), f = fract( at );
		vec2 ease = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
		#define CORNER( o ) dot( ringHash( cell + o ) * 2.0 - 1.0, f - o )
		return mix( mix( CORNER( vec2( 0, 0 ) ), CORNER( vec2( 1, 0 ) ), ease.x ), mix( CORNER( vec2( 0, 1 ) ), CORNER( vec2( 1, 1 ) ), ease.x ), ease.y );
	}
	void main() {`).replace('#include <map_fragment>', `
	{
		vec2 spot = vMapUv * ${metres.toFixed(3)} + 40.0;
		float depth = ringNoise( spot * vec2( 0.42, 2.3 ) ) * ${wander.toFixed(2)} + ringNoise( spot * vec2( 1.3, 6.0 ) ) * 0.16 + ringNoise( spot * vec2( 5.0, 31.0 ) ) * 0.018;
		float heart = 0.0;
		vec2 patchSize = vec2( 0.9, 0.34 ), home = floor( spot / patchSize );
		for ( int i = 0; i < 4; i ++ ) {
			vec2 cell = home + vec2( i % 2, i / 2 ) - step( fract( spot / patchSize ), vec2( 0.5 ) );
			vec2 luck = ringHash( cell + 7.0 );
			if ( luck.x > ${knots.toFixed(2)} ) continue;
			vec2 away = ( spot - ( cell + 0.25 + 0.5 * ringHash( cell + 19.0 ) ) * patchSize ) * vec2( 0.55, 1.0 );
			float size = mix( 0.007, 0.017, luck.y );
			depth += 0.5 * exp( - dot( away, away ) / ( size * size * 7.0 ) );
			heart = max( heart, 1.0 - smoothstep( size * 0.7, size, length( away ) ) );
		}
		float rings = depth / ${wide.toFixed(3)};
		float blur = fwidth( rings );
		float f = fract( rings );
		// Each ring darkens slowly and ends sharply. Far away they blend into one colour.
		float dark = mix( smoothstep( 0.25, 0.9, f ) * ( 1.0 - smoothstep( 0.92, 1.0, f ) ), 0.34, smoothstep( 0.35, 1.1, blur ) );
		vec4 veneer = texture2D( map, vMapUv );
		float pores = clamp( dot( veneer.rgb, vec3( 0.333 ) ) / 0.45, 0.6, 1.3 );
		float fibre = 1.0 + 0.16 * ringNoise( spot * vec2( 9.0, 420.0 ) ) * ( 1.0 - smoothstep( 0.3, 1.0, fwidth( spot.y * 420.0 ) ) );
		float stain = 1.0 + 0.22 * ringNoise( spot * vec2( 0.8, 1.9 ) + 90.0 );
		vec3 timber = mix( ${vec3(early)}, ${vec3(late)}, dark );
		timber = mix( timber, ${vec3(late)} * 0.28, heart * 0.85 );
		timber *= pow( pores, 1.6 ) * fibre * stain;
		diffuseColor.rgb *= timber;
	}`)
  })
  return wood
}

const INK = new Color('#3a3f49')
const BOARD = new Color('#c59e6c')

/**
 * Prints a grid of lines `apart` metres apart on a board material, changing it. UVs have to be in metres.
 * `usual` is the texture's typical colour. It is shifted to a shared colour, so that boards from different textures match.
 */
export const printLines = (board: MeshStandardMaterial, { apart, usual, contrast }: { apart: number; usual: Color; contrast: number }) => {
  const metres = 1 / board.map!.repeat.x
  return patchOne(board, `printed ${apart} ${usual.getHexString()} ${contrast}`, shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
	{
		vec3 strands = ${vec3(BOARD)} * pow( texture2D( map, vMapUv ).rgb / ${vec3(usual)}, vec3( ${contrast.toFixed(2)} ) );
		vec2 square = vMapUv * ${(metres / apart).toFixed(5)};
		vec2 fromLine = abs( fract( square + 0.5 ) - 0.5 ) * ${apart.toFixed(4)};
		// Thin lines get fainter with distance, so that they don't shimmer.
		vec2 pixel = max( fwidth( square ) * ${apart.toFixed(4)}, vec2( 1e-5 ) );
		vec2 line = clamp( ( 0.0014 - fromLine ) / pixel + 0.5, 0.0, 1.0 ) * min( vec2( 1.0 ), 0.0028 / pixel );
		// The ink misses the strands that sit low.
		float worn = clamp( dot( strands, vec3( 1.1 ) ), 0.35, 1.0 );
		diffuseColor.rgb *= mix( strands, ${vec3(INK)}, max( line.x, line.y ) * worn * 0.7 );
	}`)
  })
}
