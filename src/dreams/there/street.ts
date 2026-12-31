import { BackSide, Color, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene, Shape, Vector3, type Object3D } from 'three'
import { material, model, sky } from '../../engine/assets.ts'
import type { DreamScene } from '../../engine/dream.ts'
import { Batch, block, dice, scatter, slice, within, type Placement } from '../../engine/kit.ts'
import { shareShadows } from '../../engine/light.ts'
import { cityNoise, footstep, listenFrom, NEW_YORK, playAt, playSound } from '../../engine/sound.ts'
import { hush, say } from '../../engine/subtitles.ts'
import { birdsong } from './birds.ts'
import { BLOCK, copies, fences, HOUSE, kerbs, KERB_HEIGHT, middleOf, PERIOD, planSolids, rows, SIDES, SIGHT, STREET, toBlock, TO_KERB, wayBack, type Car } from './block.ts'
import { buildEndWall, buildFence, buildHouse, coloured, type Kit } from './brownstone.ts'
import { plantTrees } from './foliage.ts'
import { loadPhone } from './phone.ts'
import { BEGINNING, isPhoneUp, next } from './story.ts'

const HAZE = new Color('#dcc393')
const SUN = new Vector3(0.78, 0.5, 0.377).normalize()
/** The sun's compass angle in the sky photo, in radians. */
const SUN_IN_PHOTO = 0.63

const loadMaterials = async () => {
  const [ashlar, stone, brick, asphalt, flags] = await Promise.all([
    material('ashlar', { vertexColors: true, roughness: 0.95 }), material('concrete', { vertexColors: true, roughness: 0.95 }), material('brick', { vertexColors: true, roughness: 0.95 }),
    material('asphalt', { color: '#8d8d90', roughnessMap: null, roughness: 1 }), material('flags', { color: '#d6d3cc' }),
  ])
  return {
    ashlar, stone, brick, asphalt, flags,
    plain: new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: DoubleSide }),
    glass: new MeshStandardMaterial({ color: '#8fa0aa', transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.6, depthWrite: false, envMapIntensity: 5 }),
  }
}
type Materials = Awaited<ReturnType<typeof loadMaterials>>

/** A square slab with round corners, whose top is at `top`. */
const slab = (half: number, corner: number, top: number, thick: number) => {
  const shape = new Shape().moveTo(-half + corner, -half)
  for (const [x, y, turn] of [[half - corner, -half + corner, -90], [half - corner, half - corner, 0], [-half + corner, half - corner, 90], [-half + corner, -half + corner, 180]] as const) {
    shape.absarc(x, y, corner, turn * Math.PI / 180, (turn + 90) * Math.PI / 180)
  }
  return new ExtrudeGeometry(shape.closePath(), { depth: thick, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2).translate(0, top - thick, 0)
}

const layGround = (batch: Batch, m: Materials) => {
  const here: Placement = { at: [0, 0, 0] }
  const edge = BLOCK / 2 + TO_KERB
  batch.add(m.asphalt, block(PERIOD, 0.2, PERIOD), { at: [0, -KERB_HEIGHT - 0.1, 0] })
  batch.add(m.plain, coloured(slab(edge, 3, -0.004, 0.3), '#8d8b86'), here)
  batch.add(m.flags, slab(edge - 0.17, 2.83, 0, 0.2), here)
  const paint = (geometry: ReturnType<typeof block>, placement: Placement) => batch.add(m.plain, coloured(geometry, '#c9c9c4'), placement)
  for (const side of SIDES) for (const end of [-1, 1]) {
    const row = toBlock({ side, along: 0, out: 0, up: -KERB_HEIGHT + 0.004 })
    for (let out = TO_KERB + 0.5; out < STREET.front; out += 1.2) paint(block(2.7, 0.008, 0.6), within(row, { at: [end * (BLOCK / 2 + 4.2), 0, out] }))
  }
}

const parkCars = async (): Promise<Object3D[]> => {
  const [taxi, passat, suv, coveredCar, volvos] = await Promise.all([model('taxi'), model('passat'), model('suv'), model('coveredCar'), model('volvos')])
  const cars: Record<Car, Object3D> = { taxi, passat, suv, coveredCar, redVolvo: slice(volvos, 'x', -9, 0), blueVolvo: slice(volvos, 'x', 0, 9) }
  const parked = kerbs.flatMap(kerb => kerb.cars)
  return Object.entries(cars).filter(([name]) => parked.some(p => p.car === name)).map(([name, car]) => scatter(car, parked.filter(p => p.car === name).map(({ spot }) => toBlock({ ...spot, up: -KERB_HEIGHT }))))
}

const furnish = async (): Promise<Object3D[]> => {
  const [lamp, hydrant, bin, bag] = await Promise.all([model('streetLamp'), model('hydrant'), model('streetBin'), model('trashBag')])
  return [
    scatter(lamp, kerbs.flatMap(k => k.lamps).map(toBlock)), scatter(hydrant, kerbs.flatMap(k => k.hydrants).map(toBlock)),
    scatter(bin, kerbs.flatMap(k => k.bins).map(toBlock)), scatter(bag, kerbs.flatMap(k => k.bags).map(toBlock)),
  ]
}

/** One block, in three parts. `close` is only worth drawing nearby, and `distant` takes its place further off. */
const buildBlock = async (m: Materials) => {
  const kit: Kit = { solid: new Batch(), fine: new Batch(), distant: new Batch(), materials: m }
  layGround(kit.solid, m)
  for (const side of SIDES) {
    const row = toBlock({ side, along: 0, out: 0 })
    rows[side]!.forEach((house, i) => buildHouse(kit, within(row, { at: [middleOf(i), 0, 0] }), house, i === 0))
    buildEndWall(kit, within(row, { at: [-BLOCK / 2, 0, -HOUSE.depth / 2], turn: [0, -90, 0] }), rows[side]![0]!)
    for (const fence of fences(side)) buildFence(kit, row, fence)
  }
  const [{ near, far, litter, drift }, cars, props] = await Promise.all([plantTrees(kit, m.flags), parkCars(), furnish()])
  const [whole, close, distant] = [new Group(), new Group(), new Group()]
  whole.add(kit.solid.build(), ...cars)
  close.add(kit.fine.build(), ...near, ...props, litter)
  distant.add(kit.distant.build(), ...far)
  return { whole, close, distant, drift }
}

/** A ring of haze around the player, which hides where the street stops. */
const buildHaze = () => {
  const ring = new CylinderGeometry(SIGHT - 3, SIGHT - 3, 60, 48, 12, true)
  const heights = ring.getAttribute('position')
  const colours = Array.from({ length: heights.count }, (_, i) => [HAZE.r, HAZE.g, HAZE.b, 1 - MathUtils.smoothstep(heights.getY(i), -16, 22)]).flat()
  ring.setAttribute('color', new Float32BufferAttribute(colours, 4))
  // Drawn before the windows, which are see-through too.
  const haze = new Mesh(ring.translate(0, 28, 0), new MeshBasicMaterial({ vertexColors: true, transparent: true, fog: false, depthWrite: false, side: BackSide }))
  haze.renderOrder = -1
  return haze
}
/** How far from the middle of a block its small parts can be seen, in metres. */
const CLOSE = 80

const START = { feet: [-31.4, 0, -7], yaw: -88, pitch: 4, fov: 74 } as const

export const brownstones: DreamScene = {
  name: 'brownstones',
  shot: START,
  picturedAt: 0,
  closeUps: {
    middle: { shot: { feet: [-20, 0, 0], yaw: -84, pitch: 6, fov: 74 }, picturedAt: 0 },
    stoop: { shot: { feet: [-20, 0, -5], yaw: 20, pitch: 12, fov: 74 }, picturedAt: 0 },
    corner: { shot: { feet: [-6, 0, 6], yaw: -50, pitch: 8, fov: 78 }, picturedAt: 0 },
    window: { shot: { feet: [-25, 0, -7], yaw: 0, pitch: 22, fov: 50 }, picturedAt: 0 },
    phone: { shot: START, picturedAt: 54, taps: { 52: 'Tab' } },
    roots: { shot: { feet: [-29, 0, -7.4], yaw: -65, pitch: -28, fov: 70 }, picturedAt: 0 },
    seamEnd: { shot: { feet: [PERIOD / 2 - 0.01, 0, -6.6], yaw: -90, pitch: 4, fov: 74 }, picturedAt: 0 },
    seamStart: { shot: { feet: [-PERIOD / 2 - 0.01, 0, -6.6], yaw: -90, pitch: 4, fov: 74 }, picturedAt: 0 },
  },
  async load() {
    const phone = await loadPhone()
    const random = dice(9)
    const scene = new Scene()
    const [m, air] = await Promise.all([loadMaterials(), sky('autumn')])
    scene.background = scene.environment = air
    scene.backgroundRotation.y = scene.environmentRotation.y = SUN_IN_PHOTO - Math.atan2(SUN.z, SUN.x)
    scene.environmentIntensity = 0.45
    scene.fog = new Fog(HAZE, 25, SIGHT - 4)
    const haze = buildHaze()

    const { whole, close, distant, drift } = await buildBlock(m)
    const blocks = copies.map(([x, z]) => {
      const copy = new Group()
      const [near, far] = [close.clone(), distant.clone()]
      copy.add(whole.clone(), near, far)
      copy.position.set(x, 0, z)
      return { copy, near, far, x, z }
    })
    scene.add(...blocks.map(b => b.copy), drift.leaves, haze)
    const first = [PERIOD / 2, 0, PERIOD / 2] as const
    shareShadows(blocks.map(b => b.copy), first)

    const sun = new DirectionalLight(new Color(1, 0.82, 0.48), 9)
    sun.target.position.set(...first)
    sun.position.copy(SUN).multiplyScalar(90).add(sun.target.position)
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(4096)
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 62, bottom: -62, near: 1, far: 190 })
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.04
    sun.shadow.radius = 2.5
    scene.add(sun, sun.target, new HemisphereLight('#c9cfd6', '#a07c4c', 1.4))

    return {
      scene,
      solids: planSolids(),
      beams: { sun, colour: new Color(1, 0.7, 0.26).multiplyScalar(1.8), density: 0.01, sky: new Color(1.7, 1.2, 0.56), period: PERIOD },
      look: { film: 'video', exposure: 1.1, bloom: 0.2, grain: 0.05, vignette: 0.35, saturation: 0.18, contrast: 0.12, fringe: 0.0005 },
      carried: phone.carried,
      begin() {
        phone.reset()
        let story = BEGINNING
        let stepped = 0
        let companion: number | undefined
        const birds = birdsong(random.between)
        return {
          startSound: () => cityNoise(NEW_YORK).stop,
          update(seconds, player) {
            const { x, z } = wayBack(player.feet.x, player.feet.z)
            if (x !== 0 || z !== 0) player.shift(new Vector3(x, 0, z))
            drift.update(seconds, player.feet)
            haze.position.set(player.feet.x, 0, player.feet.z)
            for (const { near, far, x, z } of blocks) {
              near.visible = Math.hypot(x - player.feet.x, z - player.feet.z) < CLOSE
              far.visible = !near.visible
            }

            listenFrom(player.eye)
            const call = birds.update(seconds, player.feet)
            if (call) void playAt(call.id, call.volume, new Vector3(call.at.x, call.at.y, call.at.z))
            if (player.steps !== stepped) {
              stepped = player.steps
              footstep('stone')
              companion = random.between(0.12, 0.24)
            }
            // Someone is walking next to the dreamer. They can only be heard.
            if (companion !== undefined && (companion -= seconds) <= 0) {
              companion = undefined
              footstep('stone', 0.55, 0.65)
            }

            const [taps, clicks, notches, slid] = [player.takeTaps(), player.takeClicks(), player.takeNotches(), player.takeSlide()]
            const { story: later, says } = next(story, { seconds, metresWalked: player.metresWalked, wantsPhone: taps.includes('Tab') && (player.glance === 0 || player.glance === 1) })
            story = later
            if (says) say(says)
            const isUp = isPhoneUp(story)
            if (isUp !== player.isLookingDown) {
              void playSound('pocket', 0.5)
              hush()
            }
            player.isLookingDown = isUp
            if (isUp) phone.handle({ clicks: clicks.length, isPressing: player.isPressing('left'), slid, notches })
            return story.kind === 'over' ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
}
