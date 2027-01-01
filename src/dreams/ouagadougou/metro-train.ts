import { Color, Group, MeshStandardMaterial, Mesh } from 'three'
import { model } from '../../engine/assets.ts'
import { matrix, sift } from '../../engine/kit.ts'
import { patchOne } from '../../engine/light.ts'
import { CAR, STATION } from './metro-plan.ts'

/** How far out the doors move to slide inside the wall. */
const POCKET = 0.02
const rgb = (hex: string) => `vec3( ${new Color(hex).toArray().map(n => n.toFixed(4)).join()} )`

/** Repaints part of the car by where it is, in place of its worn texture. `paint` is GLSL that sets `diffuseColor.rgb`. It can use `at`, which is metres from the middle of the floor, and `isInside`. */
const repaint = (material: MeshStandardMaterial, name: string, paint: string) => patchOne(material, `repainted ${name}`, shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
	{
		vec3 at = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz - vec3( 0.0, 0.0, ${STATION.track.toFixed(3)} );
		vec3 out_ = inverseTransformDirection( normalize( vNormal ), viewMatrix );
		bool isInside = dot( out_.yz, at.yz - vec2( 1.3, 0.0 ) ) < 0.0;
		${paint}
	}
	#include <emissivemap_fragment>`)
})

/** Cream enamel over oak inside, and cream over deep red outside, with a brass line between them. */
const WALLS = `
		float band = smoothstep( 0.0, 0.004, at.y - 0.93 );
		float line = 1.0 - smoothstep( 0.012, 0.016, abs( at.y - 0.93 ) );
		float grain = 0.93 + 0.07 * sin( at.x * 140.0 + 3.0 * sin( at.y * 9.0 + at.x * 2.0 ) );
		diffuseColor.rgb = isInside ? mix( ${rgb('#8a5a34')} * grain, ${rgb('#ecdfc4')}, band ) : mix( ${rgb('#6e1f1c')}, ${rgb('#e6dfcd')}, band );
		diffuseColor.rgb = mix( diffuseColor.rgb, ${rgb('#b08a4c')}, line );`

/** The train, clean and well kept, with the doors on the platform side cut free so that they can slide. */
export const buildTrain = async (): Promise<{ train: Group; slide(open: number): void }> => {
  const whole = await model('metroCar')
  whole.applyMatrix4(matrix({ at: [0, -0.1, STATION.track], turn: [0, -90, 0] }))
  whole.updateMatrixWorld(true)
  const plain = { roughnessMap: null, metalnessMap: null, normalMap: null, aoMap: null, metalness: 0, roughness: 0.4 }
  const brass = { ...plain, map: null, color: new Color('#b8935a'), metalness: 0.85, roughness: 0.25, transparent: false, depthWrite: true }
  whole.traverse(part => {
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
    const { material } = part
    const { name } = material
    if (name === 'windows') Object.assign(material, { ...plain, transparent: true, opacity: 0.1, map: null, color: new Color('#9fb0ae'), roughness: 0.06, depthWrite: false })
    else if (name === 'rails' || name === 'guard' || name === 'material') Object.assign(material, brass)
    else if (name.endsWith('_door')) {
      Object.assign(material, { ...plain, transparent: true, alphaTest: 0.02, depthWrite: true })
      repaint(material, 'door', `${WALLS}
		if ( texture2D( map, vMapUv, 2.5 ).a < 0.9 ) diffuseColor = vec4( ${rgb('#9fb0ae')}, 0.1 );`)
    } else if (name.endsWith('_chair')) {
      Object.assign(material, { ...plain, roughness: 0.55 })
      // The texture tells the seats from their frames. Read blurred, it has no scratches.
      repaint(material, 'chair', `vec3 soft = texture2D( map, vMapUv, 4.5 ).rgb;
		diffuseColor.rgb = mix( ${rgb('#a88a5a')}, ${rgb('#7c2420')}, smoothstep( 0.05, 0.1, soft.r - soft.g ) );`)
    } else if (name === 'Body') {
      Object.assign(material, { ...plain, map: null })
      repaint(material, 'body', `${WALLS}
		if ( isInside && at.y < 0.06 ) {
			vec2 tile = fract( at.xz / 0.46 + 0.5 );
			float seam = step( 0.012, min( min( tile.x, tile.y ), min( 1.0 - tile.x, 1.0 - tile.y ) ) );
			diffuseColor.rgb = mix( ${rgb('#5b6660')}, mix( ${rgb('#2c4a44')}, ${rgb('#d8d2c2')}, step( 0.5, fract( ( floor( at.x / 0.46 + 0.5 ) + floor( at.z / 0.46 + 0.5 ) ) * 0.5 ) ) ), seam );
		}
		float tube = isInside && at.y > 2.05 ? smoothstep( 0.0, 0.01, 0.075 - abs( abs( at.z ) - 0.74 ) ) : 0.0;
		totalEmissiveRadiance += vec3( 1.0, 0.95, 0.86 ) * tube * 2.6;`)
    }
  })
  const isDoor = (z: number, name: string) => name === 'side_door' && z > STATION.track
  const train = new Group().add(sift(whole, (middle, { name }) => !isDoor(middle.z, name) && name !== 'Advertisement_posters'))
  const leaves = CAR.doors.flatMap(door => ([-1, 1] as const).map(way => {
    const leaf = sift(whole, (middle, { name }) => isDoor(middle.z, name) && Math.abs(middle.x - door) < 1 && Math.sign(middle.x - door) === way)
    train.add(leaf)
    // The model has only one pair of doors on the far side.
    if (door > -8) {
      const across = leaf.clone()
      across.rotation.y = Math.PI
      across.position.z = STATION.track * 2
      train.add(across)
    }
    return { leaf, way }
  }))
  return { train, slide(open) { for (const { leaf, way } of leaves) leaf.position.set(way * open * CAR.leaf, 0, open > 0 ? POCKET : 0) } }
}
