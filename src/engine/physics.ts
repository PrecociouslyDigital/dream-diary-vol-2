import RAPIER from '@dimforge/rapier3d-compat'
import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import type { Metres } from './dream.ts'

/** A box you can't walk through. Turns are in degrees about x, y and z. */
export type Solid = { centre: Metres; size: Metres; turn?: Metres }

const RADIUS = 0.28
const HALF_HEIGHT = 0.57
const FEET_TO_CENTRE = RADIUS + HALF_HEIGHT
export type Leap = { speed: number; gravity: number }
const GRAVITY = -18

/** Something solid that can be moved out of the way, such as a door. */
export type Gate = { solid: Solid; isOpen: boolean }

export const startPhysics = () => RAPIER.init()

/** A walking capsule that collides with solids. */
export class Body {
  readonly feet = new Vector3()
  readonly #world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  readonly #controller = this.#world.createCharacterController(0.02)
  readonly #collider = this.#world.createCollider(RAPIER.ColliderDesc.capsule(HALF_HEIGHT, RADIUS))
  readonly #gates: { gate: Gate; collider: RAPIER.Collider }[]
  #falling = 0
  #gravity = GRAVITY

  constructor(solids: readonly Solid[], feet: Metres, gates: readonly Gate[] = []) {
    this.#controller.enableAutostep(0.35, 0.1, false)
    this.#controller.enableSnapToGround(0.35)
    this.#controller.setMaxSlopeClimbAngle(MathUtils.degToRad(50))
    this.#controller.setMinSlopeSlideAngle(MathUtils.degToRad(50))
    const build = ({ centre, size, turn = [0, 0, 0] }: Solid) => {
      const [x, y, z] = turn.map(MathUtils.degToRad) as [number, number, number]
      return this.#world.createCollider(
        RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
          .setTranslation(...centre)
          .setRotation(new Quaternion().setFromEuler(new Euler(x, y, z))))
    }
    solids.forEach(build)
    this.#gates = gates.map(gate => ({ gate, collider: build(gate.solid) }))
    this.feet.set(...feet)
    this.#collider.setTranslation({ x: feet[0], y: feet[1] + FEET_TO_CENTRE, z: feet[2] })
    this.#world.step()
  }

  get isGrounded(): boolean { return this.#controller.computedGrounded() }

  /** Applies its own gravity and ignores `velocity.y`. Leaps only from the ground. */
  walk(velocity: Vector3, seconds: number, leap?: Leap) {
    for (const { gate, collider } of this.#gates) collider.setEnabled(!gate.isOpen)
    this.#falling = this.isGrounded ? leap?.speed ?? -1 : this.#falling + (this.#gravity) * seconds
    if (this.isGrounded) this.#gravity = leap?.gravity ?? GRAVITY
    const climb = this.isGrounded && !leap ? this.#slopeAlong(velocity) : 0
    this.#controller.computeColliderMovement(this.#collider, {
      x: velocity.x * seconds, y: (climb === 0 ? this.#falling : climb) * seconds, z: velocity.z * seconds,
    })
    const step = this.#controller.computedMovement()
    this.feet.add(step)
    this.#collider.setTranslation({ x: this.feet.x, y: this.feet.y + FEET_TO_CENTRE, z: this.feet.z })
    this.#world.step()
  }

  /** How fast the ground rises or falls along the way someone is walking. Without this, walking uphill is a crawl. */
  #slopeAlong(velocity: Vector3): number {
    const { x, y, z } = this.#collider.translation()
    const down = new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 })
    const ground = this.#world.castRayAndGetNormal(down, FEET_TO_CENTRE + 0.5, true, undefined, undefined, this.#collider)
    if (!ground || ground.normal.y < 0.5) return 0
    return -(ground.normal.x * velocity.x + ground.normal.z * velocity.z) / ground.normal.y
  }

  moveTo(feet: Vector3) {
    this.feet.copy(feet)
    this.#collider.setTranslation({ x: feet.x, y: feet.y + FEET_TO_CENTRE, z: feet.z })
    this.#world.step()
  }

  dispose() { this.#world.free() }
}
