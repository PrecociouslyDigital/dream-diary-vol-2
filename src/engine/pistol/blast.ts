import {
  AdditiveBlending, BoxGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, SRGBColorSpace, Vector3, type Camera,
} from 'three'
import type { Surface } from '../physics.ts'
import { dice } from '../kit.ts'
import { fling } from './flung.ts'

const SIZE = 128
const paint = (draw: (context: CanvasRenderingContext2D) => void) => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const context = canvas.getContext('2d')!
  context.translate(SIZE / 2, SIZE / 2)
  draw(context)
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  return picture
}

const fade = (context: CanvasRenderingContext2D, stops: readonly (readonly [number, string])[], radius = SIZE / 2) => {
  const round = context.createRadialGradient(0, 0, 0, 0, 0, radius)
  for (const [at, colour] of stops) round.addColorStop(at, colour)
  context.fillStyle = round
}

const drawFlash = (context: CanvasRenderingContext2D) => {
  const random = dice(5)
  for (let i = 0; i < 11; i++) {
    const length = SIZE * random.between(0.22, 0.49)
    fade(context, [[0, 'rgb(255 235 190 / 0.9)'], [0.45, 'rgb(255 160 60 / 0.55)'], [1, 'rgb(255 90 20 / 0)']], length)
    context.rotate(random.between(0.3, 0.9))
    context.beginPath()
    context.moveTo(0, -6)
    context.quadraticCurveTo(length * 0.5, -9, length, 0)
    context.quadraticCurveTo(length * 0.5, 9, 0, 6)
    context.fill()
  }
  fade(context, [[0, 'white'], [0.25, 'rgb(255 230 170 / 0.8)'], [1, 'rgb(255 140 40 / 0)']], SIZE * 0.24)
  context.fillRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE)
}

/** A hole in wood, with pale splinters torn up around it along the grain. */
const drawHole = (context: CanvasRenderingContext2D) => {
  const random = dice(8)
  for (let i = 0; i < 46; i++) {
    const [angle, length] = [random.between(0, Math.PI * 2), random.between(12, 30)]
    const [x, y] = [Math.cos(angle) * length * 0.62, Math.sin(angle) * length * 1.7]
    context.fillStyle = random.pick(['#ecd3a4', '#d9b57c', '#f4e2bd', '#8a5f33'])
    context.beginPath()
    context.moveTo(-3, 0)
    context.lineTo(x, y)
    context.lineTo(3, 0)
    context.fill()
  }
  fade(context, [[0, '#050302'], [0.75, '#0c0704'], [1, 'rgb(40 24 12 / 0)']], 15)
  context.beginPath()
  context.ellipse(0, 0, 14, 15, 0, 0, Math.PI * 2)
  context.fill()
}

const FLASH_SECONDS = 0.055
const OUT = new Vector3(0, 0, 1)

/** The flash and smoke at the muzzle, and the damage where the bullet lands. */
export const buildBlast = () => {
  const group = new Group()
  const light = new PointLight(new Color(1, 0.72, 0.4), 0, 0, 2)
  const flame = new Group()
  const fire = new MeshBasicMaterial({ map: paint(drawFlash), color: new Color(5, 4.4, 3.6), transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const front = new Mesh(new PlaneGeometry(0.3, 0.3), fire)
  front.position.z = -0.03
  // `front` is what the shooter sees. Two more planes give the flash depth from the side.
  const sides = [0, Math.PI / 2].map(roll => {
    const side = new Mesh(new PlaneGeometry(0.34, 0.16), fire)
    side.rotation.set(0, Math.PI / 2, 0)
    side.position.z = -0.1
    const turned = new Group()
    turned.add(side)
    turned.rotation.z = roll
    return turned
  })
  flame.add(front, ...sides)

  const hole = new Mesh(new PlaneGeometry(0.06, 0.06), new MeshStandardMaterial({ map: paint(drawHole), transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  const cloud = paint(context => {
    fade(context, [[0, 'rgb(255 255 255 / 0.8)'], [0.5, 'rgb(255 255 255 / 0.3)'], [1, 'rgb(255 255 255 / 0)']])
    context.fillRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE)
  })
  const puff = (colour: string, size: number) => new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: cloud, color: colour, transparent: true, opacity: 0, depthWrite: false }))
  const [dust, smoke] = [puff('#c9a877', 0.34), puff('#9a938a', 0.22)]
  const wood = new MeshStandardMaterial({ color: '#dcb981', roughness: 0.9 })
  const splinters = Array.from({ length: 12 }, (_, i) => new Mesh(new BoxGeometry(0.0018, 0.0022, 0.008 + (i % 4) * 0.006), wood))
  group.add(light, flame, hole, dust, smoke, ...splinters)

  const random = dice(21)
  let since = Infinity
  let muzzle = new Vector3()
  let hit: Surface | undefined
  let flying: ReturnType<typeof fling>[] = []
  const show = () => {
    const isLit = since < FLASH_SECONDS
    flame.visible = isLit
    light.intensity = isLit ? 26 * (1 - since / FLASH_SECONDS) : 0
    smoke.visible = since < 0.6
    hole.visible = hit !== undefined
    dust.visible = hit !== undefined && since < 0.6
    for (const splinter of splinters) splinter.visible = hit !== undefined
  }
  show()
  return {
    group,
    /** Clears away the last shot. */
    reset() { since = Infinity; hit = undefined; flying = []; show() },
    /** `way` is a unit vector along the barrel. `surface` is what the bullet hits, if anything. */
    fire(from: Vector3, way: Vector3, surface: Surface | undefined) {
      since = 0
      muzzle = from.clone().addScaledVector(way, 0.05)
      light.position.copy(from).addScaledVector(way, 0.12)
      flame.position.copy(from)
      flame.quaternion.setFromUnitVectors(OUT, way.clone().negate()).multiply(new Quaternion().setFromAxisAngle(OUT, random.between(0, 6)))
      hit = surface
      if (!surface) return
      hole.position.copy(surface.at).addScaledVector(surface.facing, 0.002)
      hole.quaternion.setFromUnitVectors(OUT, surface.facing)
      flying = splinters.map(splinter => {
        splinter.position.copy(surface.at).addScaledVector(surface.facing, 0.02)
        const scattered = new Vector3(random.between(-1, 1), random.between(-0.6, 1.2), random.between(-1, 1)).multiplyScalar(1.5)
        return fling(splinter, { velocity: scattered.addScaledVector(surface.facing, random.between(1, 4)), spin: new Vector3(random.between(-30, 30), random.between(-30, 30), 0), radius: 0.004, bounce: 0.3 })
      })
    },
    /** Call every frame. */
    update(seconds: number, eye: Camera, surfaceAlong: (from: Vector3, way: Vector3, metres: number) => Surface | undefined) {
      since += seconds
      const grown = 1 - Math.exp(-since * 9)
      for (const [cloud, at, drift, most] of [[dust, hit ? hit.at.clone().addScaledVector(hit.facing, 0.05 + grown * 0.22) : muzzle, 0, 0.75], [smoke, muzzle, 0.1, 0.35]] as const) {
        cloud.position.copy(at).y += drift * grown
        cloud.quaternion.copy(eye.quaternion)
        cloud.scale.setScalar(0.25 + grown * 1.5)
        cloud.material.opacity = most * Math.max(0, 1 - since / 0.6)
      }
      if (hit) for (const fly of flying) fly(seconds, surfaceAlong)
      show()
    },
  }
}
