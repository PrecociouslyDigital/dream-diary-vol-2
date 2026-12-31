import { BufferAttribute, Color, ConeGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three'
import { dice } from '../../engine/kit.ts'

const RING = { flames: 20, radius: 0.043, height: 0.066, lean: 0.38 }
const FLAME = { width: 0.0052, height: 0.027 }

/** A ring of gas flames for the burner. Call `burn` every frame to make them flicker. */
export const gasRing = () => {
  const cone = new ConeGeometry(1, 1, 8, 6, true).translate(0, 0.5, 0)
  const position = cone.getAttribute('position')
  const colours = new Float32Array(position.count * 4)
  const [root, tip] = [new Color('#1a48ff'), new Color('#9fdcff')]
  for (let i = 0; i < position.count; i++) {
    const up = position.getY(i)
    const swell = 1 + 0.55 * Math.sin(Math.min(1, up * 1.6) * Math.PI)
    position.setXYZ(i, position.getX(i) * swell, up, position.getZ(i) * swell)
    colours.set([...root.clone().lerp(tip, up).toArray(), 0.9 - 0.6 * up ** 2], i * 4)
  }
  cone.setAttribute('color', new BufferAttribute(colours, 4))
  const mesh = new InstancedMesh(cone, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), RING.flames)
  mesh.frustumCulled = false

  const random = dice(77)
  const flames = Array.from({ length: RING.flames }, (_, i) => ({ angle: i / RING.flames * Math.PI * 2, size: random.between(0.85, 1.1), beat: random.between(9, 17), phase: random.between(0, 7) }))
  let time = 0
  const [place, turn, up] = [new Matrix4(), new Quaternion(), new Vector3(0, 1, 0)]
  const burn = (seconds: number) => {
    time += seconds
    flames.forEach(({ angle, size, beat, phase }, i) => {
      const [x, z] = [Math.cos(angle), Math.sin(angle)]
      const flicker = 1 + 0.13 * Math.sin(time * beat + phase) + 0.07 * Math.sin(time * beat * 2.3 + phase * 2)
      turn.setFromUnitVectors(up, new Vector3(x * RING.lean, 1, z * RING.lean).normalize())
      place.compose(new Vector3(x * RING.radius, RING.height, z * RING.radius), turn, new Vector3(FLAME.width, FLAME.height * size * flicker, FLAME.width))
      mesh.setMatrixAt(i, place)
    })
    mesh.instanceMatrix.needsUpdate = true
  }
  burn(0)
  return { mesh, burn }
}
