import { Box2, Vector2, type PerspectiveCamera, type Vector3 } from 'three'

/** The pixel bounds of a flat opening, from the top left. `corners` go around its edge in world coordinates. Empty when the opening is out of sight. */
export const openingOnScreen = (eye: PerspectiveCamera, corners: readonly Vector3[], { width, height }: { width: number; height: number }): Box2 => {
  const seen = corners.map(corner => corner.clone().applyMatrix4(eye.matrixWorldInverse))
  // Points behind the eye can't be projected, so clip the opening just in front of it.
  const inFront = seen.flatMap((corner, i) => {
    const next = seen[(i + 1) % seen.length]!
    const kept = corner.z <= -eye.near ? [corner] : []
    return (corner.z <= -eye.near) === (next.z <= -eye.near) ? kept : [...kept, corner.clone().lerp(next, (-eye.near - corner.z) / (next.z - corner.z))]
  })
  if (inFront.length === 0) return new Box2()
  const box = new Box2().setFromPoints(inFront.map(corner => {
    const { x, y } = corner.applyMatrix4(eye.projectionMatrix)
    return new Vector2((x + 1) / 2 * width, (1 - y) / 2 * height)
  }))
  box.min.floor()
  box.max.ceil()
  return box.intersect(new Box2(new Vector2(), new Vector2(width, height)))
}
