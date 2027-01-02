import { BoxGeometry, Color, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Material } from 'three'
import { material, model } from '../../engine/assets.ts'
import { Batch, glow, scatter, type Placement } from '../../engine/kit.ts'
import { place } from '../../engine/layout.ts'
import { fill } from './boxes.ts'
import { DOOR, HALL, ROOM, WALL, WINDOW } from './hall-plan.ts'

const buildShell = (batch: Batch, { boards, paper, trim }: Record<'boards' | 'paper' | 'trim', Material>) => {
  const { left, right, near, far } = ROOM
  const top = HALL.ceiling
  fill(batch, boards, [left, -0.08, far], [right, 0, near + WALL - 0.02])
  fill(batch, paper, [left, top, far], [right, top + 0.1, near])
  fill(batch, paper, [left - 0.1, 0, far], [left, top, near])
  fill(batch, paper, [right, 0, far], [right + 0.1, top, near])
  const [l, r] = [DOOR.x - DOOR.wide / 2 - 0.02, DOOR.x + DOOR.wide / 2 + 0.02]
  const inner = near - 0.02
  fill(batch, paper, [left, 0, inner], [l, top, near])
  fill(batch, paper, [r, 0, inner], [right, top, near])
  fill(batch, paper, [l, DOOR.tall + 0.02, inner], [r, top, near])
  const { x, wide, sill, head } = WINDOW
  const [w0, w1] = [x - wide / 2, x + wide / 2]
  fill(batch, paper, [left, 0, far - 0.2], [w0, top, far])
  fill(batch, paper, [w1, 0, far - 0.2], [right, top, far])
  fill(batch, paper, [w0, 0, far - 0.2], [w1, sill, far])
  fill(batch, paper, [w0, head, far - 0.2], [w1, top, far])
  // A sash window in a plain wooden casing.
  for (const at of [w0, w1]) fill(batch, trim, [at - 0.06, sill, far], [at + 0.06, head, far + 0.025])
  fill(batch, trim, [w0 - 0.1, head, far], [w1 + 0.1, head + 0.11, far + 0.03])
  fill(batch, trim, [w0 - 0.12, sill - 0.04, far - 0.1], [w1 + 0.12, sill, far + 0.07])
  for (const y of [sill + 0.03, (sill + head) / 2, head - 0.03]) fill(batch, trim, [w0 + 0.06, y - 0.025, far - 0.14], [w1 - 0.06, y + 0.025, far - 0.1])
  for (const at of [w0 + 0.03, w1 - 0.03]) fill(batch, trim, [at - 0.03, sill, far - 0.14], [at + 0.03, head, far - 0.1])
  for (const [x0, x1, z0, z1] of [[left, right, far, far + 0.018], [left, left + 0.018, far + 0.018, inner], [right - 0.018, right, far + 0.018, inner]] as const) fill(batch, trim, [x0, 0, z0], [x1, 0.1, z1])
}

/** Venetian blinds, half open. One slat in nine hangs crooked. */
const hangBlinds = () => {
  const { x, wide, sill, head } = WINDOW
  const count = Math.floor((head - sill - 0.05) / 0.042)
  const slats = new InstancedMesh(new BoxGeometry(wide - 0.04, 0.0016, 0.048), new MeshStandardMaterial({ color: '#d8d2c0', roughness: 0.6 }), count)
  for (let i = 0; i < count; i++) slats.setMatrixAt(i, new Matrix4().makeTranslation(x, head - 0.05 - i * 0.042, ROOM.far - 0.05)
    .multiply(new Matrix4().makeRotationZ(i % 9 === 4 ? 0.03 : 0)).multiply(new Matrix4().makeRotationX(MathUtils.degToRad(i % 9 === 4 ? 40 : 24))))
  slats.castShadow = slats.receiveShadow = true
  slats.computeBoundingSphere()
  return slats
}

const DESK = { x: -2.28, z: -8.35 }

/** A messy studio: a mattress on the floor, a gaming computer, and a kitchenette. */
export const buildStudio = async () => {
  const [boards, paper, trim, bed, pc, desk, chair, kitchen, pizza, clothes, basket, cans, bin, cartons, radiator] = await Promise.all([
    material('hallFloor', { color: '#9a7350', roughness: 0.5 }), material('plaster', { color: '#b3ae9b', roughness: 0.9 }), material('plaster', { color: '#cfc6ae', roughness: 0.5 }),
    model('messyBed'), model('gamingPc'), model('gamingDesk'), model('gamingChair'), model('kitchenette'), model('pizzaBox'), model('clothesPile'), model('laundryBasket'), model('energyDrinks'), model('trashBag'), model('cartons'), model('castRadiator'),
  ])
  const batch = new Batch()
  buildShell(batch, { boards, paper, trim })
  const pane = new Mesh(new BoxGeometry(WINDOW.wide + 0.4, WINDOW.head - WINDOW.sill + 0.4, 0.01), new MeshBasicMaterial({ color: new Color(2.6, 3, 3.6) }))
  pane.position.set(WINDOW.x, (WINDOW.sill + WINDOW.head) / 2, ROOM.far - 0.3)
  const many = (thing: Group, placements: readonly Placement[]) => scatter(thing, placements)
  return new Group().add(
    batch.build(), hangBlinds(), pane,
    place('studio bed', bed, { at: [-2.08, 0, -10.5] }),
    place('studio desk', desk, { at: [DESK.x, 0, DESK.z], turn: [0, 90, 0] }),
    place('studio computer', glow(pc, 1.1), { at: [DESK.x, 0.725, DESK.z] }),
    place('studio chair', chair, { at: [-1.5, 0, -8.05], turn: [0, -52, 0] }),
    place('studio kitchen', kitchen, { at: [ROOM.right - 0.34, 0, -9.1], turn: [0, -90, 0] }),
    place('studio radiator', radiator, { at: [WINDOW.x + 0.35, 0, ROOM.far + 0.11] }),
    place('studio basket', basket, { at: [0.85, 0, -11.1], turn: [0, 24, 0] }),
    place('studio cartons', cartons, { at: [1.45, 0, -10.75], turn: [0, 12, 0] }),
    many(pizza, [{ at: [-0.2, 0, -8.9], turn: [0, 40, 0] }, { at: [1.5, 0.915, -9.4], turn: [0, -75, 0] }]),
    many(clothes, [{ at: [-1.35, 0, -9.35], turn: [0, 20, 0], scale: 0.8 }, { at: [0.45, 0, -10.3], turn: [0, 130, 0] }, { at: [-2.3, 0, -7.1], turn: [0, 210, 0], scale: 0.7 }]),
    many(cans, [{ at: [DESK.x + 0.22, 0.735, DESK.z + 0.62], turn: [0, 70, 0], scale: 0.9 }, { at: [-1.2, 0, -10.75], turn: [0, 15, 0] }, { at: [1.55, 0.915, -8.5], turn: [0, 110, 0] }]),
    many(bin, [{ at: [1.5, 0, -7.55], turn: [0, 40, 0] }, { at: [1.15, 0, -7.3], turn: [0, 160, 0], scale: 0.8 }]),
  )
}
export const GLOW_AT = { x: DESK.x + 0.75, y: 1.1, z: DESK.z } as const
