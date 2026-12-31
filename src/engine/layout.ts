import { Object3D } from 'three'
import { matrix, type Placement } from './kit.ts'
import layout from './layout.json'

const saved: Record<string, number[]> = layout
const nudgeable = new Map<string, Object3D>()

/** Wraps a prop so that nudging mode can move it. A saved position overrides `placement`. */
export const place = (name: string, prop: Object3D, placement: Placement): Object3D => {
  const holder = new Object3D()
  holder.add(prop)
  const moved = saved[name]
  if (moved) holder.matrix.fromArray(moved)
  else holder.matrix.copy(matrix(placement))
  holder.matrix.decompose(holder.position, holder.quaternion, holder.scale)
  prop.traverse(part => { part.castShadow = part.receiveShadow = true })
  nudgeable.set(name, holder)
  return holder
}

export const props = (): ReadonlyMap<string, Object3D> => nudgeable

export const saveNudge = async (name: string) => {
  const prop = nudgeable.get(name)
  if (!prop) return
  prop.updateMatrix()
  saved[name] = prop.matrix.toArray()
  await fetch('/save-layout', { method: 'POST', body: JSON.stringify(saved) })
}
