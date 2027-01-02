import { BackSide, Color, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight, InstancedMesh, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Scene, Shape, Vector2, Vector3, type Object3D, type Texture } from 'three'
import { material, model, sky } from '../../engine/assets.ts'
import { sceneWith } from '../../engine/scene.ts'
import { Batch, block, dice, matrix, scatter, within, type Placement } from '../../engine/kit.ts'
import { castOnce, reflectionsAt, shareShadows } from '../../engine/light.ts'
import { rest } from '../../engine/pace.ts'
import { cityNoise, footstep, listenFrom, NEW_YORK, playAt, playSound } from '../../engine/sound.ts'
import { hush, say } from '../../engine/subtitles.ts'
import { birdsong } from './birds.ts'
import { beds, BLOCK, CARS, copies, doorAt, doorInReach, fences, FLOORS, forSides, fromBlock, HOUSE, kerbs, KERBSTONE, KERB_HEIGHT, middleOf, PERIOD, planSolids, rows, SIDES, SIGHT, STREET, toBlock, TO_FENCE, TO_KERB, viewOfSide, wayBack, type Side } from './block.ts'
import { buildEndWall, buildFence, buildHouse, coloured, type Kit } from './brownstone.ts'
import { shadowsOnCloth } from './curtains.ts'
import { plantTrees } from './foliage.ts'
import { planJoints, planSlabs } from './paving.ts'
import { loadPhone } from './phone.ts'
import { BEGINNING, isPhoneUp, next } from './story.ts'
import { fillBin, plantYards } from './yards.ts'

const HAZE = new Color('#cbd3d6')
const SUN = new Vector3(0.82, 0.5, 0.27).normalize()
/** The sun's compass angle in the sky photo, in radians. */
const SUN_IN_PHOTO = 0.63

const loadMaterials = async () => {
  const [ashlar, stone, brick, asphalt, paving, kerb, iron, wood, cloth] = await Promise.all([
    material('ashlar', { vertexColors: true, roughness: 0.95 }), material('concrete', { vertexColors: true, roughness: 0.95 }), material('brick', { vertexColors: true, roughness: 0.95 }),
    material('asphalt', { color: '#8d8d90', roughnessMap: null, roughness: 1 }), material('pouredConcrete', { vertexColors: true, color: '#adafa8', roughness: 0.95 }),
    material('granite', { color: '#b9b6b0', roughness: 0.8 }), material('castIron', { vertexColors: true, roughness: 0.55, metalness: 0.35, normalScale: new Vector2(1.6, 1.6), side: DoubleSide }),
    material('doorWood', { vertexColors: true, roughness: 0.42 }), material('curtain', { vertexColors: true, roughness: 1, metalness: 0, side: DoubleSide }),
  ])
  // Fakes light from the bright houses opposite, so the pavement stays pale in the shade.
  Object.assign(paving, { emissive: new Color('#e2e8dc'), emissiveMap: paving.map, emissiveIntensity: 0.85 })
  return {
    ashlar, stone, brick, asphalt, paving, kerb, iron, wood, cloth, shadow: shadowsOnCloth(),
    plain: new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: DoubleSide }),
    // Pulled towards the eye, or the lines flicker in the distance.
    joint: new MeshStandardMaterial({ color: '#4a4843', roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }),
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
  batch.add(m.kerb, slab(edge, 3, -0.014, 0.3), here)
  batch.add(m.paving, coloured(slab(edge - KERBSTONE, 3 - KERBSTONE, -0.006, 0.2), '#ededed'), here)
  for (const { at, size, turn, shade } of planSlabs()) {
    const piece = block(...size)
    // Every slab shows a different part of the texture.
    const uv = piece.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + at[0], uv.getY(i) - at[2])
    batch.add(m.paving, coloured(piece, '#ffffff', new Color(shade, shade, shade)), { at, turn })
  }
  for (const { at, size, turn } of planJoints()) batch.add(m.joint, block(...size), { at, turn })
  const paint = (geometry: ReturnType<typeof block>, placement: Placement) => batch.add(m.plain, coloured(geometry, '#c9c9c4'), placement)
  for (const side of SIDES) for (const end of [-1, 1]) {
    const row = toBlock({ side, along: 0, out: 0, up: -KERB_HEIGHT + 0.004 })
    for (let out = TO_KERB + 0.5; out < STREET.front; out += 1.2) paint(block(2.7, 0.008, 0.6), within(row, { at: [end * (BLOCK / 2 + 4.2), 0, out] }))
  }
}

const PAINT = /^(M_Paint|main_frame|lambert8SG|material_1_24)$/
/** Lacquers a car and lets it reflect the street around it. One of the models comes with its own shadow, which is hidden. */
const polish = (car: Object3D, reflections: Texture): Object3D => {
  car.traverse(part => {
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
    const { material } = part
    part.visible = material.name !== 'M_Dome'
    const shiny = { envMap: reflections, envMapIntensity: 1.1 }
    if (!PAINT.test(material.name)) { part.material = Object.assign(material.clone(), shiny); return }
    const { map, color, normalMap, roughnessMap } = material
    part.material = Object.assign(new MeshPhysicalMaterial({ map, color, normalMap, roughnessMap, roughness: 0.55, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 }), shiny)
  })
  return car
}

type Parked = { near: Record<Side, Object3D[]>; far: Record<Side, Object3D[]>; polishAll(reflections: Texture): void }
const parkCars = async (): Promise<Parked> => {
  const used = CARS.filter(name => kerbs.some(kerb => kerb.cars.some(p => p.car === name)))
  const models = await Promise.all(used.map(async name => ({ name, near: await model(name), far: await model(`${name}Far`) })))
  const park = (which: 'near' | 'far') => forSides(side => models.flatMap(car => {
    const spots = kerbs[side]!.cars.filter(p => p.car === car.name).map(({ spot }) => toBlock({ ...spot, up: -KERB_HEIGHT }))
    return spots.map(spot => {
      const parked = car[which].clone()
      parked.applyMatrix4(matrix(spot))
      parked.traverse(part => { part.castShadow = part.receiveShadow = part instanceof Mesh && part.material.name !== 'M_Dome' })
      return parked
    })
  }))
  const [near, far] = [park('near'), park('far')]
  return { near, far, polishAll(reflections) { for (const cars of [near, far]) for (const car of Object.values(cars).flat()) polish(car, reflections) } }
}

const furnish = async (): Promise<{ whole: Object3D[]; close: Record<Side, Object3D> }> => {
  const [lamp, hydrant, bin, bag, lantern, urn] = await Promise.all([model('streetLamp'), model('hydrant'), model('streetBin'), model('trashBag'), model('lantern'), model('urn')])
  const spots = SIDES.flatMap(side => rows[side]!.map((house, i) => ({ side, door: middleOf(i) + doorAt(house) })))
  return {
    // The arms of the lanterns reach out along z.
    close: forSides(side => scatter(lantern, spots.filter(spot => spot.side === side).flatMap(({ door }) => [-1.21, 1.21].map(by => toBlock({ side, along: door + by, out: 0.19, up: FLOORS.parlour + 1.85, turn: 180 }))))),
    whole: [
      scatter(lamp, kerbs.flatMap(k => k.lamps).map(toBlock)), scatter(hydrant, kerbs.flatMap(k => k.hydrants).map(toBlock)),
      scatter(fillBin(bin), kerbs.flatMap(k => k.bins).map(toBlock)), scatter(bag, kerbs.flatMap(k => k.bags).map(toBlock)),
      scatter(urn, beds.flatMap(bed => bed.urn ? [toBlock(bed.urn)] : [])),
    ],
  }
}

/** One block. Each side of it has parts that are only worth drawing nearby, and plainer ones that take their place further off. */
const buildBlock = async (m: Materials) => {
  const solid = new Batch()
  const kits = forSides((): Kit => ({ solid, fine: new Batch(), distant: new Batch(), planters: [], materials: m }))
  layGround(solid, m)
  for (const side of SIDES) {
    const [kit, row] = [kits[side], toBlock({ side, along: 0, out: 0 })]
    for (const [i, house] of rows[side]!.entries()) {
      await buildHouse(kit, within(row, { at: [middleOf(i), 0, 0] }), house, i === 0)
      await rest()
    }
    // The end wall faces the street on the next side.
    buildEndWall(kits[((side + 3) % 4) as Side], within(row, { at: [-BLOCK / 2, 0, -HOUSE.depth / 2], turn: [0, -90, 0] }), rows[side]![0]!)
    for (const [i, fence] of fences(side).entries()) {
      buildFence(kit, row, fence, rows[side]![Math.min(i, rows[side]!.length - 1)]!.fence)
      await rest()
    }
  }
  const [{ near, leaves, drift }, cars, props] = await Promise.all([plantTrees(kits, m.paving), parkCars(), furnish()])
  const yards = await plantYards(kits)
  const whole = new Group()
  whole.add(await solid.buildSlowly(), ...props.whole, ...yards.whole)
  const sides = []
  for (const side of SIDES) {
    const [close, distant] = [new Group(), new Group()]
    close.add(await kits[side].fine.buildSlowly(), ...near[side], ...cars.near[side], ...yards.close[side], props.close[side], leaves[side].mesh)
    distant.add(await kits[side].distant.buildSlowly(), ...cars.far[side])
    sides.push({ side, close, distant, fallen: leaves[side] })
  }
  return { whole, sides, drift, polishAll: cars.polishAll }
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

/** Seconds before a locked door can be tried again. */
const RATTLE = 0.8

const START = { feet: [-31.4, 0, -7], yaw: -88, pitch: 4, fov: 74 } as const

export const brownstones = sceneWith(['phone', 'touch', 'use'], {
  name: 'brownstones',
  shot: START,
  picturedAt: 0,
  closeUps: {
    middle: { shot: { feet: [-20, 0, 0], yaw: -84, pitch: 6, fov: 74 }, picturedAt: 0 },
    stoop: { shot: { feet: [-20, 0, -5], yaw: 20, pitch: 12, fov: 74 }, picturedAt: 0 },
    corner: { shot: { feet: [-6, 0, 6], yaw: -50, pitch: 8, fov: 78 }, picturedAt: 0 },
    window: { shot: { feet: [-24.4, 0, -7.6], yaw: 8, pitch: 16, fov: 62 }, picturedAt: 0 },
    car: { shot: { feet: [-14, -0.15, -1.5], yaw: -62, pitch: -8, fov: 60 }, picturedAt: 0.05 },
    gutter: { shot: { feet: [-24, 0, -6.2], yaw: -96, pitch: -30, fov: 64 }, picturedAt: 0.05 },
    carved: { shot: { feet: [-19, 0, 4.4], yaw: 173, pitch: 24, fov: 34 }, picturedAt: 0 },
    carvedDoor: { shot: { feet: [-23.5, 0, 4.4], yaw: 172, pitch: 20, fov: 60 }, picturedAt: 0 },
    urn: { shot: { feet: [-21.6, 0, -6.6], yaw: 28, pitch: -10, fov: 62 }, picturedAt: 0 },
    lantern: { shot: { feet: [-27.4, 1.5, -8.2], yaw: 15, pitch: 14, fov: 60 }, picturedAt: 0 },
    door: { shot: { feet: [-27.9, 0, -7.4], yaw: 22, pitch: 10, fov: 58 }, picturedAt: 0.05 },
    away: { shot: { feet: [0, -0.15, 0], yaw: 96, pitch: 9, fov: 74 }, picturedAt: 0.05 },
    phone: { shot: START, picturedAt: 54, taps: { 52: 'phone' } },
    roots: { shot: { feet: [-29, 0, -7.4], yaw: -65, pitch: -28, fov: 70 }, picturedAt: 0 },
    seamEnd: { shot: { feet: [PERIOD / 2 - 0.01, 0, -6.6], yaw: -90, pitch: 4, fov: 74 }, picturedAt: 0 },
    seamStart: { shot: { feet: [-PERIOD / 2 - 0.01, 0, -6.6], yaw: -90, pitch: 4, fov: 74 }, picturedAt: 0 },
  },
  async load(stage) {
    const phone = await loadPhone()
    const random = dice(9)
    const scene = new Scene()
    const [m, air] = await Promise.all([loadMaterials(), sky('autumn')])
    scene.background = scene.environment = air
    scene.backgroundRotation.y = scene.environmentRotation.y = SUN_IN_PHOTO - Math.atan2(SUN.z, SUN.x)
    scene.environmentIntensity = 0.45
    scene.fog = new Fog(HAZE, 25, SIGHT - 4)
    const haze = buildHaze()

    const { whole, sides, drift, polishAll } = await buildBlock(m)
    const blocks = copies.map(([x, z]) => {
      const copy = new Group()
      copy.add(whole.clone())
      const fronts = sides.map(({ side, close, distant, fallen }) => {
        const [near, far] = [close.clone(), distant.clone()]
        // Copies of a leaf move together, so that kicked leaves stay kicked in every copy of the block.
        const leaves = near.children.at(-1)
        if (leaves instanceof InstancedMesh) leaves.instanceMatrix = fallen.mesh.instanceMatrix
        copy.add(near, far)
        return { side, near, far, fallen }
      })
      copy.position.set(x, 0, z)
      return { copy, x, z, fronts }
    })
    scene.add(...blocks.map(b => b.copy), drift.leaves, haze)
    // The sun shines from the other blocks at the crossing onto this one, so all of its shadows are cast by something.
    const first = [-PERIOD / 2, 0, -PERIOD / 2] as const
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
    scene.add(sun, sun.target, new HemisphereLight('#c3d3e6', '#9c8461', 1.5))
    await castOnce(stage, scene, sun)
    polishAll(await reflectionsAt(stage, scene, [-20, 1, 0]))

    return {
      scene,
      solids: planSolids(),
      beams: { sun, colour: new Color(1, 0.74, 0.34).multiplyScalar(1.5), density: 0.0062, sky: new Color(0.86, 1, 1.24), period: PERIOD, corner: -PERIOD },
      look: { film: 'video', exposure: 1.02, bloom: 0.2, grain: 0.05, vignette: 0.35, saturation: 0.18, contrast: 0.12, fringe: 0.0005 },
      carried: phone.carried,
      begin() {
        phone.reset()
        let story = BEGINNING
        let stepped = 0
        let rustle = 0
        let sinceRattle = RATTLE
        const was = new Vector3(...START.feet)
        let companion: number | undefined
        const birds = birdsong(random.between)
        return {
          startSound: () => cityNoise(NEW_YORK).stop,
          update(seconds, player) {
            const { x, z } = wayBack(player.feet.x, player.feet.z)
            if (x !== 0 || z !== 0) {
              player.shift(new Vector3(x, 0, z))
              was.add(new Vector3(x, 0, z))
            }
            drift.update(seconds, player.feet)
            haze.position.set(player.feet.x, 0, player.feet.z)
            const stride = seconds > 0 ? { x: (player.feet.x - was.x) / seconds, z: (player.feet.z - was.z) / seconds } : { x: 0, z: 0 }
            was.copy(player.feet)
            let kicked = 0
            for (const { x, z, fronts } of blocks) for (const { side, near, far, fallen } of fronts) {
              const { along, out } = fromBlock(side, player.feet.x - x, player.feet.z - z)
              const beyond = Math.max(0, Math.abs(along) - BLOCK / 2)
              const view = viewOfSide(side, player.feet.x - x, player.feet.z - z)
              near.visible = view === 'near'
              far.visible = view === 'far'
              if (out > -1 && beyond < 7 && out < STREET.front + 1) {
                const [ahead, down] = [fromBlock(side, stride.x, stride.z), fromBlock(side, 0, 0)]
                kicked += fallen.stir({ along, out, up: player.feet.y }, { along: ahead.along, out: ahead.out - down.out }, seconds)
              }
            }
            rustle = Math.max(0, rustle - seconds)
            if (kicked > 5 && rustle === 0) {
              rustle = 0.3
              void playSound('leaves', Math.min(0.5, kicked / 50))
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

            const [asks, touches, tries, notches, slid] = [player.take('phone'), player.take('touch'), player.take('use'), player.takeNotches(), player.takeSlide()]
            const { story: later, says } = next(story, { seconds, metresWalked: player.metresWalked, wantsPhone: phone.hasStarted || (asks > 0 && (player.glance === 0 || player.glance === 1)) })
            story = later
            if (says) say(says)
            const isUp = isPhoneUp(story)
            if (isUp !== player.isLookingDown) {
              void playSound('pocket', 0.5)
              hush()
            }
            player.isLookingDown = isUp
            phone.walkTo(player.metresWalked)
            const knob = touches + tries > 0 && player.glance === 0 ? doorInReach(player.eye.position.toArray(), player.looking.toArray()) : undefined
            sinceRattle += seconds
            if (knob && sinceRattle > RATTLE) {
              sinceRattle = 0
              void playAt('lockedDoor', 0.5, new Vector3(...knob))
            }
            if (isUp) phone.handle({ clicks: touches, isPressing: player.isDoing('touch'), slid, notches })
            return story.kind === 'over' ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
})
