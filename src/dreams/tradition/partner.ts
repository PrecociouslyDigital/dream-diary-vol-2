import { Box3, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3, type BufferGeometry, type Object3D } from 'three'
import { model } from '../../engine/assets.ts'
import { dropPieces } from '../../engine/kit.ts'
import { sitAt } from './posture.ts'
import { restOf, rig } from './skeleton.ts'

const at = (x: number, y: number, z: number) => new Vector3(x, y, z)

/** The star off a police badge, without the shield behind it. */
const buildStar = async (): Promise<Object3D> => {
  const isStar = ({ min, max }: Box3) => max.x - min.x > 0.03 && max.x < 0.02 && max.y - min.y > 0.025
  const star = dropPieces(await model('policeBadge'), piece => !isStar(piece))
  star.traverse(part => { if (part instanceof Mesh) part.material = new MeshStandardMaterial({ color: '#e0b04e', metalness: 0.75, roughness: 0.32 }) })
  star.position.set(0, -0.039, 0)
  return new Group().add(star)
}

/** Her lashes are solid black strips, which look like thick paint up close. They all use one black square of the texture. */
const withoutLashes = (geometry: BufferGeometry): BufferGeometry => {
  const uv = geometry.getAttribute('uv')
  const isLash = (i: number) => uv.getX(i) > 0.249 && uv.getX(i) < 0.304 && uv.getY(i) > 0.797 && uv.getY(i) < 0.851
  const corners = [...geometry.index!.array]
  return geometry.clone().setIndex(corners.filter((_, i) => !isLash(corners[i - i % 3]!)))
}

/** The player's partner, seated across the table. */
export const seatPartner = async () => {
  const standing = await model('partner')
  let skin: Mesh | undefined
  standing.traverse(part => { if (part instanceof Mesh) skin = part })
  // The model is marked as see-through all over, which shows her eyes and teeth through her skin.
  const solid = Object.assign((skin!.material as MeshStandardMaterial).clone(), { transparent: false, depthWrite: true, alphaTest: 0.5 })
  const she = rig(withoutLashes(skin!.geometry), solid)
  const { body, bone } = she
  const star = await buildStar()
  const [lapel] = new Raycaster(at(0.086, 1.3, 1), at(0, 0, -1)).intersectObject(new Mesh(skin!.geometry, solid))
  if (!lapel?.face) throw new Error('The star missed her jacket')
  star.position.copy(lapel.point).addScaledVector(lapel.face.normal, 0.001)
  star.lookAt(star.position.clone().add(lapel.face.normal))
  star.position.sub(restOf('chest'))
  star.scale.setScalar(0.75)
  bone('chest').add(star)

  sitAt(she, 0, 0)
  return { body, sit: (time: number, reading: number) => sitAt(she, time, reading) }
}
