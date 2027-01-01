import { CanvasTexture, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Object3D } from 'three'
import { model } from '../../engine/assets.ts'
import { block, sift } from '../../engine/kit.ts'
import { climbAt, ESCALATOR } from './mall-plan.ts'

/** Ribbed metal with a yellow line along the front edge of each step. */
const ribbed = (isStep: boolean): MeshStandardMaterial => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 512 })
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#8e9294'
  pen.fillRect(0, 0, 64, 512)
  pen.fillStyle = '#3d4144'
  for (let y = 0; y < 512; y += 8) pen.fillRect(0, y, 64, 3)
  if (isStep) {
    pen.fillStyle = '#d8a520'
    pen.fillRect(0, 0, 6, 512)
    for (const y of [0, 500]) pen.fillRect(0, y, 64, 12)
  }
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.wrapS = map.wrapT = RepeatWrapping
  map.anisotropy = 8
  return new MeshStandardMaterial({ map, metalness: 0.5, roughness: 0.45 })
}

const DEEP = 0.4
/** An escalator with moving steps. Call `roll` every frame. */
export const buildEscalator = async (): Promise<{ escalator: Group; roll(seconds: number): void }> => {
  const { z, tread, speed, ends: [start, end] } = ESCALATOR
  // The model's own steps can't move, so they are replaced. The model is also slightly crooked, hence the odd angle.
  const frame: Object3D = sift(await model('escalator'), (_, { name }) => name !== 'Metal_17')
  frame.scale.setScalar(1.4335)
  frame.rotation.y = (-90 - 1.82) * Math.PI / 180
  frame.position.set((ESCALATOR.from + ESCALATOR.to) / 2 + 0.012, -0.789, z)

  const count = Math.round((end - start) / DEEP)
  const every = (end - start) / count
  // `block` measures UVs in metres. The top of a step needs its picture stretched to fit once.
  const shape = block(every - 0.006, 0.34, tread)
  const uv = shape.getAttribute('uv')
  for (let i = 8; i < 12; i++) uv.setXY(i, uv.getX(i) > 0 ? 1 : 0, uv.getY(i) > 0 ? 1 : 0)
  const dark = new MeshStandardMaterial({ color: '#4a4e50', metalness: 0.5, roughness: 0.5 })
  const steps = new InstancedMesh(shape, [dark, dark, ribbed(true), dark, dark, dark], count)
  steps.instanceMatrix.setUsage(DynamicDrawUsage)
  steps.frustumCulled = false
  const plates = new Group()
  for (const [x, y] of [[start - 0.2, 0], [end + 0.2, climbAt(end)]] as const) {
    const plate = new Mesh(block(1, 0.1, tread - 0.02), ribbed(false))
    plate.position.set(x, y - 0.015, z)
    plates.add(plate)
  }
  let clock = 0
  const place = new Matrix4()
  const roll = (seconds: number) => {
    clock += seconds
    for (let i = 0; i < count; i++) {
      const x = start + (i * every + clock * speed) % (end - start)
      steps.setMatrixAt(i, place.makeTranslation(x, climbAt(x) + 0.02 - 0.17, z))
    }
    steps.instanceMatrix.needsUpdate = true
  }
  roll(0)
  return { escalator: new Group().add(frame, steps, plates), roll }
}
