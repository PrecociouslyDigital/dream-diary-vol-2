import { Raycaster, Vector2, type Object3D, type Scene } from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { props, saveNudge } from './layout.ts'
import type { Stage } from './stage.ts'

const nameOf = (hit: Object3D): string | undefined => {
  for (const [name, prop] of props()) for (let o: Object3D | null = hit; o; o = o.parent) if (o === prop) return name
  return undefined
}

/** Click a prop to grab it, drag to move it. T moves, R turns, G resizes. Every drop is saved. */
export const nudge = (stage: Stage, scene: Scene) => {
  const canvas = stage.renderer.domElement
  const gizmo = new TransformControls(stage.camera, canvas)
  scene.add(gizmo.getHelper())
  const listeners = new AbortController()
  let held: string | undefined

  gizmo.addEventListener('mouseUp', () => { if (held) void saveNudge(held) })
  canvas.addEventListener('dblclick', e => {
    const pointer = new Vector2(e.offsetX / canvas.clientWidth * 2 - 1, 1 - e.offsetY / canvas.clientHeight * 2)
    const ray = new Raycaster()
    ray.setFromCamera(pointer, stage.camera)
    held = ray.intersectObjects([...props().values()], true).map(h => nameOf(h.object)).find(n => n !== undefined)
    const prop = held && props().get(held)
    if (prop) gizmo.attach(prop)
    else gizmo.detach()
  }, { signal: listeners.signal })
  addEventListener('keydown', e => {
    if (e.code === 'KeyT') gizmo.setMode('translate')
    if (e.code === 'KeyR') gizmo.setMode('rotate')
    if (e.code === 'KeyG') gizmo.setMode('scale')
  }, { signal: listeners.signal })

  return () => {
    listeners.abort()
    scene.remove(gizmo.getHelper())
    gizmo.dispose()
  }
}
