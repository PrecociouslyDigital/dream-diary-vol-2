import RAPIER from '@dimforge/rapier3d-compat'
import { Euler, MathUtils, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three'
import type { Metres } from './dream.ts'

/** A box you can't walk through. Turns are in degrees about x, y and z. */
export type Solid = { centre: Metres; size: Metres; turn?: Metres }

/** A convex solid, given by its corners. */
export type Mound = { corners: readonly Metres[] }

const RADIUS = 0.28
const HALF_HEIGHT = 0.57
const FEET_TO_CENTRE = RADIUS + HALF_HEIGHT
export type Leap = { speed: number; gravity: number }
const GRAVITY = -18
/** Metres above the feet. */
const KNEES = 0.4

/** Something solid that can be moved out of the way, such as a door. */
export type Gate = { solid: Solid; isOpen: boolean }

/** A prop that gets knocked about. */
export type Loose = {
  prop: Object3D
  kilograms: number
  /** Hears each knock, with how hard it was in metres a second. */
  onKnock(speed: number): void
}
/** Something let go of partway through a scene. */
export type Tossed = {
  prop: Object3D
  /** Its shape, measured from the prop's origin. */
  boxes: readonly Solid[]
  kilograms: number
  velocity: Vector3
  /** Radians a second about each axis. */
  spin: Vector3
  /** Hears each knock, with how much it changed the prop's velocity. */
  onKnock(change: Vector3): void
}
/** The longest physics step while something tossed is moving, in seconds. Small things can pass through a wall if they move too far at once. */
const LONGEST_STEP = 1 / 120

export type Surface = { at: Vector3; facing: Vector3 }
const QUIETEST_KNOCK = 0.35
/** Walking into a loose thing also tips it, or it would only slide along. */
const TRIP = 0.55

export const startPhysics = () => RAPIER.init()

const boxOf = ({ centre, size, turn = [0, 0, 0] }: Solid) => {
  const [x, y, z] = turn.map(MathUtils.degToRad) as [number, number, number]
  return RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2).setTranslation(...centre).setRotation(new Quaternion().setFromEuler(new Euler(x, y, z)))
}

/** A walking capsule that collides with solids. */
export class Body {
  readonly feet = new Vector3()
  readonly #world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  readonly #controller = this.#world.createCharacterController(0.02)
  readonly #self = this.#world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased())
  readonly #collider = this.#world.createCollider(RAPIER.ColliderDesc.capsule(HALF_HEIGHT, RADIUS), this.#self)
  readonly #gates: { gate: Gate; collider: RAPIER.Collider }[]
  readonly #loose: { loose: Loose; body: RAPIER.RigidBody; collider: RAPIER.Collider; height: number }[]
  readonly #tossed: { thing: Tossed; body: RAPIER.RigidBody }[] = []
  #falling = 0
  #gravity = GRAVITY

  constructor(solids: readonly (Solid | Mound)[], feet: Metres, gates: readonly Gate[] = [], loose: readonly Loose[] = []) {
    this.#controller.enableAutostep(0.35, 0.1, false)
    this.#controller.enableSnapToGround(0.35)
    this.#controller.setMaxSlopeClimbAngle(MathUtils.degToRad(50))
    this.#controller.setMinSlopeSlideAngle(MathUtils.degToRad(50))
    const build = (solid: Solid) => this.#world.createCollider(boxOf(solid))
    for (const solid of solids) {
      if (!('corners' in solid)) { build(solid); continue }
      const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(solid.corners.flat()))
      if (!hull) throw new Error('These corners are all in one plane')
      this.#world.createCollider(hull)
    }
    this.#gates = gates.map(gate => ({ gate, collider: build(gate.solid) }))
    this.#loose = loose.map(thing => this.#drop(thing))
    this.moveTo(new Vector3(...feet))
  }

  get isGrounded(): boolean { return this.#controller.computedGrounded() }

  #drop(loose: Loose) {
    const { prop, kilograms } = loose
    prop.updateWorldMatrix(true, true)
    const inside = new Matrix4().copy(prop.matrixWorld).invert()
    const points: number[] = []
    let height = 0
    prop.traverse(part => {
      if (!(part instanceof Mesh)) return
      const position = part.geometry.getAttribute('position')
      const toProp = inside.clone().multiply(part.matrixWorld)
      for (let i = 0; i < position.count; i++) {
        const point = new Vector3().fromBufferAttribute(position, i).applyMatrix4(toProp)
        height = Math.max(height, point.y)
        points.push(...point.toArray())
      }
    })
    const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(points))
    if (!hull) throw new Error(`"${prop.name}" is too flat to knock over`)
    const { position: { x, y, z }, quaternion } = prop
    const body = this.#world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(quaternion).setAngularDamping(0.4))
    return { loose, body, height, collider: this.#world.createCollider(hull.setMass(kilograms).setFriction(0.45).setRestitution(0.3), body) }
  }

  #tick(seconds: number, walking: Vector3) {
    for (const { loose, body, collider, height } of this.#loose) this.#world.contactPair(this.#collider, collider, contact => {
      const up = new Vector3(0, 1, 0).applyQuaternion(new Quaternion().copy(body.rotation()))
      if (contact.numContacts() === 0 || up.y < 0.8 || walking.lengthSq() < 0.01) return
      const top = new Vector3().copy(body.translation()).addScaledVector(up, height)
      body.applyImpulseAtPoint(walking.clone().setY(0).multiplyScalar(loose.kilograms * TRIP * seconds / 0.05), top, true)
    })
    const steps = this.#tossed.length > 0 ? Math.ceil(seconds / LONGEST_STEP) : 1
    for (let i = 0; i < steps; i++) this.#step(seconds / steps)
  }

  #step(seconds: number) {
    const moving = [
      ...this.#loose.map(({ loose: { prop, onKnock }, body }) => ({ prop, body, hear: (change: Vector3) => onKnock(change.length()) })),
      ...this.#tossed.map(({ thing: { prop, onKnock }, body }) => ({ prop, body, hear: onKnock })),
    ].map(thing => ({ ...thing, before: new Vector3().copy(thing.body.linvel()) }))
    this.#world.timestep = seconds
    this.#world.step()
    for (const { prop, body, before, hear } of moving) {
      prop.position.copy(body.translation())
      prop.quaternion.copy(body.rotation())
      const change = new Vector3().copy(body.linvel()).sub(before).add(new Vector3(0, 9.81 * seconds, 0))
      if (change.length() > QUIETEST_KNOCK) hear(change)
    }
  }

  /** Lets go of something, which then falls and bounces. Returns a way to push it, with an impulse in newton seconds at a point in the scene. */
  toss(thing: Tossed): (push: Vector3, at: Vector3) => void {
    const { prop, boxes, kilograms, velocity, spin } = thing
    const body = this.#world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(...prop.position.toArray()).setRotation(prop.quaternion).setLinvel(...velocity.toArray()).setAngvel(spin).setAngularDamping(0.3).setCcdEnabled(true))
    for (const box of boxes) this.#world.createCollider(boxOf(box).setMass(kilograms / boxes.length).setFriction(0.45).setRestitution(0.28), body)
    this.#tossed.push({ thing, body })
    return (push, at) => body.applyImpulseAtPoint(push, at, true)
  }

  /** Replaces `walk` once the player has stopped for good. Everything else keeps moving, and nothing bumps into them. */
  rest(seconds: number) {
    this.#collider.setEnabled(false)
    if (seconds > 0) this.#tick(seconds, new Vector3())
  }

  /** Applies its own gravity and ignores `velocity.y`. Leaps only from the ground. */
  walk(velocity: Vector3, seconds: number, leap?: Leap) {
    if (seconds === 0) return
    for (const { gate, collider } of this.#gates) collider.setEnabled(!gate.isOpen)
    this.#falling = this.isGrounded ? leap?.speed ?? -1 : this.#falling + (this.#gravity) * seconds
    if (this.isGrounded) this.#gravity = leap?.gravity ?? GRAVITY
    const climb = this.isGrounded && !leap ? this.#slopeAlong(velocity) : 0
    this.#controller.computeColliderMovement(this.#collider, {
      x: velocity.x * seconds, y: (climb === 0 ? this.#falling : climb) * seconds, z: velocity.z * seconds,
    }, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC)
    const step = this.#controller.computedMovement()
    // A bump on the head ends a leap.
    if (this.#falling > 0 && step.y < this.#falling * seconds / 2) this.#falling = 0
    this.feet.add(step)
    this.#stayUp(step.y)
    this.#self.setNextKinematicTranslation({ x: this.feet.x, y: this.feet.y + FEET_TO_CENTRE, z: this.feet.z })
    this.#tick(seconds, velocity)
  }

  /** Running into a corner sometimes makes Rapier snap the player down through the floor, where they get stuck. `rose` is how far up this step went, and negative on the way down. */
  #stayUp(rose: number) {
    if (rose >= 0) return
    const { x, y, z } = this.feet
    const from = y - rose + KNEES
    const floor = this.#world.castRay(new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), KNEES - rose, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, this.#collider)
    if (floor) this.feet.y = Math.max(y, from - floor.timeOfImpact)
  }

  /** How fast the ground rises or falls along the way someone is walking. Without this, walking uphill is a crawl. */
  #slopeAlong(velocity: Vector3): number {
    const { x, y, z } = this.#collider.translation()
    const down = new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 })
    const ground = this.#world.castRayAndGetNormal(down, FEET_TO_CENTRE + 0.5, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, this.#collider)
    if (!ground || ground.normal.y < 0.5) return 0
    return -(ground.normal.x * velocity.x + ground.normal.z * velocity.z) / ground.normal.y
  }

  /** How many metres a ball can go from one spot straight towards another before it touches something solid. */
  clearance(from: Vector3, to: Vector3, radius: number): number {
    const way = to.clone().sub(from)
    const length = way.length()
    if (length === 0) return 0
    const hit = this.#world.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, way.divideScalar(length), new RAPIER.Ball(radius), 0, length, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, this.#collider)
    return hit ? hit.time_of_impact : length
  }

  /** The first solid surface along a line, and which way it faces. `way` is a unit vector. Loose things do not count. */
  surfaceAlong(from: Vector3, way: Vector3, metres: number): Surface | undefined {
    const ray = new RAPIER.Ray(from, way)
    const hit = this.#world.castRayAndGetNormal(ray, metres, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, this.#collider)
    return hit ? { at: new Vector3().copy(ray.pointAt(hit.timeOfImpact)), facing: new Vector3().copy(hit.normal) } : undefined
  }

  moveTo(feet: Vector3) {
    this.feet.copy(feet)
    this.#self.setTranslation({ x: feet.x, y: feet.y + FEET_TO_CENTRE, z: feet.z }, true)
    this.#world.timestep = 1e-4
    this.#world.step()
  }

  dispose() { this.#world.free() }
}
