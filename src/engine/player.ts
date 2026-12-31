import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import type { Shot } from './dream.ts'
import { Body, type Solid } from './physics.ts'

const EYES = 1.62
const WALK = 2.6
const RUN = 5
const STRIDE = 1.5

/** First-person movement and camera. */
export class Player {
  readonly #camera: PerspectiveCamera
  readonly #keys = new Set<string>()
  readonly #listeners = new AbortController()
  readonly #velocity = new Vector3()
  #body: Body
  #yaw: number
  #pitch: number
  #walked = 0

  constructor(camera: PerspectiveCamera, canvas: HTMLElement, solids: readonly Solid[], shot: Shot) {
    this.#camera = camera
    this.#body = new Body(solids, shot.feet)
    this.#yaw = MathUtils.degToRad(shot.yaw)
    this.#pitch = MathUtils.degToRad(shot.pitch)
    camera.fov = shot.fov
    camera.rotation.order = 'YXZ'
    camera.updateProjectionMatrix()
    this.#look()

    const { signal } = this.#listeners
    addEventListener('keydown', e => this.#keys.add(e.code), { signal })
    addEventListener('keyup', e => this.#keys.delete(e.code), { signal })
    addEventListener('blur', () => this.#keys.clear(), { signal })
    addEventListener('mousemove', e => {
      if (document.pointerLockElement !== canvas) return
      this.#yaw -= e.movementX * 0.0022
      this.#pitch = MathUtils.clamp(this.#pitch - e.movementY * 0.0022, -1.55, 1.55)
    }, { signal })
  }

  get feet(): Vector3 { return this.#body.feet }
  get pose(): Shot {
    const { x, y, z } = this.feet
    return { feet: [x, y, z], yaw: MathUtils.radToDeg(this.#yaw), pitch: MathUtils.radToDeg(this.#pitch), fov: this.#camera.fov }
  }
  get looking(): Vector3 { return this.#camera.getWorldDirection(new Vector3()) }
  get metresWalked(): number { return this.#walked }

  #axis(minus: readonly string[], plus: readonly string[]) {
    const held = (codes: readonly string[]) => Number(codes.some(c => this.#keys.has(c)))
    return held(plus) - held(minus)
  }

  #look() {
    const sway = Math.sin(this.#walked / STRIDE * Math.PI * 2) * 0.022
    this.#camera.position.copy(this.feet).add(new Vector3(0, EYES + sway, 0))
    this.#camera.rotation.set(this.#pitch, this.#yaw, 0)
  }

  update(seconds: number) {
    const wanted = new Vector3(this.#axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']), 0, this.#axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']))
      .clampLength(0, 1)
      .multiplyScalar(this.#keys.has('ShiftLeft') || this.#keys.has('ShiftRight') ? RUN : WALK)
      .applyAxisAngle(new Vector3(0, 1, 0), this.#yaw)
    this.#velocity.lerp(wanted, 1 - Math.exp(-10 * seconds))
    const before = this.feet.clone()
    this.#body.walk(this.#velocity, seconds)
    this.#walked += Math.hypot(this.feet.x - before.x, this.feet.z - before.z)
    this.#look()
  }

  /** Swings the player around an upright line, facing and all. */
  turnAbout(x: number, z: number, degrees: number) {
    const angle = MathUtils.degToRad(degrees)
    const [centre, up] = [new Vector3(x, 0, z), new Vector3(0, 1, 0)]
    this.#body.moveTo(this.feet.clone().sub(centre).applyAxisAngle(up, angle).add(centre))
    this.#velocity.applyAxisAngle(up, angle)
    this.#yaw += angle
    this.#look()
  }

  dispose() {
    this.#listeners.abort()
    this.#body.dispose()
  }
}
