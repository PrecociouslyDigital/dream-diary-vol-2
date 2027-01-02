import { Quaternion, Vector3, type Object3D } from 'three'
import type { Surface } from '../physics.ts'

const GRAVITY = 9.81
type Throw = { velocity: Vector3; /** Radians a second about each axis. */ spin: Vector3; radius: number; /** The share of its speed that it keeps when it bounces. */ bounce: number }

/** Throws something small, which bounces off whatever is solid. Call the returned function every frame to move it. */
export const fling = (thing: Object3D, { velocity, spin, radius, bounce }: Throw) => {
  const [speed, turning] = [velocity.clone(), spin.clone()]
  return (seconds: number, surfaceAlong: (from: Vector3, way: Vector3, metres: number) => Surface | undefined) => {
    speed.y -= GRAVITY * seconds
    const step = speed.length() * seconds
    const hit = step > 0 ? surfaceAlong(thing.position, speed.clone().normalize(), step + radius) : undefined
    if (hit) {
      thing.position.copy(hit.at).addScaledVector(hit.facing, radius)
      speed.reflect(hit.facing).multiplyScalar(bounce)
      turning.multiplyScalar(0.6)
    } else thing.position.addScaledVector(speed, seconds)
    const angle = turning.length() * seconds
    if (angle > 0) thing.quaternion.premultiply(new Quaternion().setFromAxisAngle(turning.clone().normalize(), angle))
  }
}
