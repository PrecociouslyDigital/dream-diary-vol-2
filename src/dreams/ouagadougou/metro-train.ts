import { type BufferGeometry, Color, Float32BufferAttribute, Group, MathUtils, Mesh, MeshStandardMaterial, type Vector3 } from 'three'
import { model } from '../../engine/assets.ts'
import { Batch, block, matrix, piecesOf, sift } from '../../engine/kit.ts'
import { patchOne } from '../../engine/light.ts'
import { hangStraps } from './hand-straps.ts'
import { buildDisplay } from './line-map.ts'
import { CAR, cars, STATION } from './metro-plan.ts'
import type { Push } from './strap-swing.ts'

/** The doors move out first, and then slide along the outside of the car. */
const DOORS = { out: 0.108, until: 0.3 } as const
/** Where along the car the middle of each window with a map is. */
const DISPLAYS = [-4.77, 0.76, 6.29] as const
/** Puts one whole picture on each pane, the right way round for someone inside. */
const fitPicture = (pane: Mesh) => {
  const { geometry } = pane
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const [position, isFar] = [geometry.getAttribute('position'), min.z < STATION.track]
  const uv = Array.from({ length: position.count }, (_, i) => {
    const across = (position.getX(i) - min.x) / (max.x - min.x)
    return [isFar ? across : 1 - across, (position.getY(i) - min.y) / (max.y - min.y)]
  }).flat()
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
}
const rgb = (hex: string) => `vec3( ${new Color(hex).toArray().map(n => n.toFixed(4)).join()} )`

/** Repaints part of the car by where it is, in place of its worn texture. `paint` is GLSL that sets `diffuseColor.rgb`. It can use `at`, which is metres from the middle of the floor, and `isInside`. */
const repaint = (material: MeshStandardMaterial, name: string, paint: string) => patchOne(material, `repainted ${name}`, shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
	{
		vec3 at = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz - vec3( 0.0, 0.0, ${STATION.track.toFixed(3)} );
		at.x = mod( at.x + ${(CAR.apart / 2).toFixed(3)}, ${CAR.apart.toFixed(3)} ) - ${(CAR.apart / 2).toFixed(3)};
		vec3 out_ = inverseTransformDirection( normalize( vNormal ), viewMatrix );
		bool isInside = abs( at.x ) > 10.3 && abs( out_.x ) > 0.6 ? out_.x * at.x < 0.0 : dot( out_.yz, at.yz - vec2( 1.3, 0.0 ) ) < 0.0;
		${paint}
	}
	#include <emissivemap_fragment>`)
})

/** Marks the red parts of the seats in their vertex colours. The rest is trim. Each piece is marked as a whole, so that the trim's colour can't show through the red. */
const findSeats = ({ geometry, material }: Mesh<BufferGeometry, MeshStandardMaterial>) => {
  const SIZE = 256
  const pen = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }).getContext('2d')!
  pen.drawImage(material.map!.image as CanvasImageSource, 0, 0, SIZE, SIZE)
  const { data } = pen.getImageData(0, 0, SIZE, SIZE)
  const uv = geometry.getAttribute('uv')
  const pixel = (n: number) => Math.floor(MathUtils.euclideanModulo(n, 1) * SIZE)
  const colours = new Float32Array(uv.count * 3)
  for (const corners of piecesOf(geometry, ['position', 'uv'])) {
    let [red, green] = [0, 1]
    for (const i of corners) {
      const at = (pixel(uv.getY(i)) * SIZE + pixel(uv.getX(i))) * 4
      red += data[at]!
      green += data[at + 1]!
    }
    if (red > green * 1.8) for (const i of corners) colours.fill(1, i * 3, i * 3 + 3)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3))
}

/** Cream enamel over oak inside, and cream over deep red outside, with a brass line between them. */
const WALLS = `
		float band = smoothstep( 0.0, 0.004, at.y - 0.93 );
		float line = 1.0 - smoothstep( 0.012, 0.016, abs( at.y - 0.93 ) );
		float along = abs( out_.x ) > 0.6 ? at.z : at.x;
		float board = along / 0.115;
		float grain = ( 0.9 + 0.16 * fract( sin( floor( board ) * 12.99 ) * 43758.5 ) ) * ( 1.0 - 0.45 * ( 1.0 - smoothstep( 0.0, 0.03 + fwidth( board ), min( fract( board ), 1.0 - fract( board ) ) ) ) );
		diffuseColor.rgb = isInside ? mix( ${rgb('#8a5a34')} * grain, ${rgb('#ecdfc4')}, band ) : mix( ${rgb('#6e1f1c')}, ${rgb('#e6dfcd')}, band );
		diffuseColor.rgb = mix( diffuseColor.rgb, ${rgb('#b08a4c')}, line );`

/** The train: three cars, clean and well kept, with the doors on the platform side cut free so that they can slide. */
export const buildTrain = async (): Promise<{ train: Group; slide(open: number): void; move(left: number): void; sway(seconds: number, push: Push): void }> => {
  const [whole, { glass, move }] = await Promise.all([model('metroCar'), buildDisplay()])
  whole.applyMatrix4(matrix({ at: [0, -0.1, STATION.track], turn: [0, -90, 0] }))
  whole.updateMatrixWorld(true)
  const plain = { roughnessMap: null, metalnessMap: null, normalMap: null, aoMap: null, metalness: 0, roughness: 0.4 }
  const brass = { ...plain, map: null, color: new Color('#b8935a'), metalness: 0.85, roughness: 0.25, transparent: false, depthWrite: true }
  whole.traverse(part => {
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
    const { material } = part
    const { name } = material
    if (name === 'windows') Object.assign(material, { ...plain, transparent: true, opacity: 0.035, map: null, color: new Color('#10181a'), roughness: 0.06, depthWrite: false })
    else if (name === 'rails' || name === 'guard' || name === 'material') Object.assign(material, brass)
    else if (name.endsWith('_door')) {
      Object.assign(material, { ...plain, transparent: true, alphaTest: 0.02, depthWrite: true })
      repaint(material, 'door', `${WALLS}
		if ( texture2D( map, vMapUv, 2.5 ).a < 0.9 ) diffuseColor = vec4( ${rgb('#10181a')}, 0.035 );`)
    } else if (name.endsWith('_chair')) {
      findSeats(part as Mesh<BufferGeometry, MeshStandardMaterial>)
      Object.assign(material, { ...plain, roughness: 0.55, vertexColors: true })
      repaint(material, 'chair', `diffuseColor.rgb = mix( ${rgb('#a88a5a')}, ${rgb('#7c2420')}, step( 0.5, vColor.r ) );`)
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
  const displayAt = ({ x, z }: Vector3, name: string) => name === 'windows' && Math.abs(z - STATION.track) > 1.5 ? DISPLAYS.findIndex(middle => Math.abs(x - middle) < 0.72) : -1
  // The hand straps replace the rigid hooks in the model, and the bar they hang from.
  const isHook = ({ y, z }: Vector3, name: string) => name === 'rails' && y > 2.15 && Math.abs(z - STATION.track) < 0.3
  const car = new Group().add(sift(whole, (middle, { name }) => !isHook(middle, name) && name !== 'side_door' && name !== 'Advertisement_posters' && displayAt(middle, name) < 0))
  for (const i of DISPLAYS.keys()) for (const side of [-1, 1]) {
    const pane = sift(whole, (middle, { name }) => displayAt(middle, name) === i && Math.sign(middle.z - STATION.track) === side).children[0] as Mesh
    fitPicture(pane)
    pane.material = glass
    car.add(pane)
  }
  const leaves = CAR.doors.flatMap(door => ([-1, 1] as const).map(way => {
    const leaf = sift(whole, (middle, { name }) => isDoor(middle.z, name) && Math.abs(middle.x - door) < 1 && Math.sign(middle.x - door) === way)
    car.add(leaf)
    // The other side reuses this side's doors. The model has only one pair there, and it doesn't fit its doorway.
    const across = leaf.clone()
    across.rotation.y = Math.PI
    across.position.set(door * 2, 0, STATION.track * 2)
    car.add(across)
    return { place: car.children.indexOf(leaf), way }
  }))
  // The doors hang from a rail on the outside.
  const steel = new MeshStandardMaterial({ color: '#b8935a', metalness: 0.6, roughness: 0.35 })
  for (const door of CAR.doors) {
    const rail = new Mesh(block(CAR.leaf * 4 + 0.1, 0.05, 0.085), steel)
    rail.position.set(door, 1.995, STATION.track + 1.635)
    car.add(rail)
  }
  // Rubber folds join the cars. Each is a hollow frame as wide as a car, which hides the gap.
  const rubber = new MeshStandardMaterial({ color: '#1b1c1e', roughness: 0.9 })
  const folds = new Batch()
  for (const side of [-1, 1]) for (const [i, along] of [-0.3, -0.18, -0.06, 0.06, 0.18, 0.3].entries()) {
    const [x, wide, top] = [side * CAR.apart / 2 + along, 1.4 - (i % 2) * 0.06, 2.02 - (i % 2) * 0.06]
    for (const edge of [-1, 1]) folds.add(rubber, block(0.11, top - 0.14, 0.14), { at: [x, top / 2, STATION.track + edge * (wide - 0.07)] })
    for (const y of [-0.07, top]) folds.add(rubber, block(0.11, 0.14, wide * 2), { at: [x, y, STATION.track] })
  }
  const { straps, sway } = hangStraps(steel)
  const all = cars.map(x => { const copy = car.clone(); copy.position.x = x; return copy })
  return {
    train: new Group().add(...all, folds.build(), straps), move, sway,
    slide(open) {
      const [out, along] = [MathUtils.smoothstep(open, 0, DOORS.until) * DOORS.out, MathUtils.smoothstep(open, DOORS.until * 0.8, 1) * CAR.leaf]
      for (const copy of all) for (const { place, way } of leaves) copy.children[place]!.position.set(way * along, 0, out)
    },
  }
}
