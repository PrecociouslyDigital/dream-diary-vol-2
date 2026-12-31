import RAPIER from '@dimforge/rapier3d-compat'
import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import type { Metres } from './dream.ts'

/** A box you can't walk through. Turns are in degrees about x, y and z. */
export type Solid = { centre: Metres; size: Metres; turn?: Metres }

const RADIUS = 0.28
const HALF_HEIGHT = 0.57
const FEET_TO_CENTRE = RADIUS + HALF_HEIGHT
const GRAVITY = -18

export const startPhysics = () => RAPIER.init()

/** A walking capsule that collides with solids. */
export class Body {
  readonly feet = new Vector3()
  readonly #world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  readonly #controller = this.#world.createCharacterController(0.02)
  readonly #collider = this.#world.createCollider(RAPIER.ColliderDesc.capsule(HALF_HEIGHT, RADIUS))
  #falling = 0

  constructor(solids: readonly Solid[], feet: Metres) {
    this.#controller.enableAutostep(0.35, 0.1, false)
    this.#controller.enableSnapToGround(0.35)
    this.#controller.setMaxSlopeClimbAngle(MathUtils.degToRad(50))
    for (const { centre, size, turn = [0, 0, 0] } of solids) {
      const [x, y, z] = turn.map(MathUtils.degToRad) as [number, number, number]
      this.#world.createCollider(
        RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
          .setTranslation(...centre)
          .setRotation(new Quaternion().setFromEuler(new Euler(x, y, z))))
    }
    this.feet.set(...feet)
    this.#collider.setTranslation({ x: feet[0], y: feet[1] + FEET_TO_CENTRE, z: feet[2] })
    this.#world.step()
  }

  /** Applies gravity itself and ignores `velocity.y`. */
  walk(velocity: Vector3, seconds: number) {
    this.#falling = this.#controller.computedGrounded() ? -1 : this.#falling + GRAVITY * seconds
    this.#controller.computeColliderMovement(this.#collider, {
      x: velocity.x * seconds, y: this.#falling * seconds, z: velocity.z * seconds,
    })
    const step = this.#controller.computedMovement()
    this.feet.add(step)
    this.#collider.setTranslation({ x: this.feet.x, y: this.feet.y + FEET_TO_CENTRE, z: this.feet.z })
    this.#world.step()
  }

  moveTo(feet: Vector3) {
    this.feet.copy(feet)
    this.#collider.setTranslation({ x: feet.x, y: feet.y + FEET_TO_CENTRE, z: feet.z })
    this.#world.step()
  }

  dispose() { this.#world.free() }
}
