import { CanvasTexture, Group, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector2, Vector3, type WebGLRenderer } from 'three'
import { model } from '../../engine/assets.ts'
import type { Action } from '../../engine/actions.ts'
import type { Lean, PlayerFor } from '../../engine/player.ts'
import { LETTER, SHEET_AT, TABLE } from './bar-plan.ts'
import { CRAYONS, type Crayon } from './crayon-box.ts'
import { PAPER, SHEETS, type Point, type Sheet } from './form.ts'
import { loadReport } from './report.ts'
import { drag, isSigned, lift, press, UNSIGNED, wait, type Signature } from './signature.ts'

/** What each crayon's material is called in the model. The red one has no name of its own. */
const WAX: Record<Crayon, { name: string; tint?: readonly [number, number, number] }> = {
  red: { name: 'material' }, orange: { name: 'Orange' }, yellow: { name: 'Yellow' }, green: { name: 'Green', tint: [1, 0.85, 0.3] }, blue: { name: 'Blue' }, purple: { name: 'Violet' },
}
/** What the player can do at the table. */
export const DESK_ACTIONS = ['lean in', 'sit back', 'page left', 'page right', 'draw'] as const satisfies readonly Action[]
const colours = Object.keys(CRAYONS) as Crayon[]
const WIDE = 0.0075
/** Where a crayon lies when it isn't held, in the gap between the sheets. */
const homeOf = (crayon: Crayon) => {
  const i = colours.indexOf(crayon)
  return { x: [0.002, -0.003, 0.004, 0, -0.004, 0.003][i]!, z: 0.1 + i * 0.03, turn: [4, -6, 2, 9, -3, -8][i]! }
}

const SURFACE = TABLE.top + 0.0008
const { degToRad, clamp } = MathUtils

/** Where a spot on the table is on a sheet, in points. */
export const onSheet = (sheet: Sheet, { x, z }: { x: number; z: number }): Point => {
  const { x: middle, z: centre, turn } = SHEET_AT[sheet]
  const [dx, dz, angle] = [x - middle, z - centre, degToRad(turn)]
  return {
    x: ((dx * Math.cos(angle) - dz * Math.sin(angle)) / LETTER.width + 0.5) * PAPER.width,
    y: ((dx * Math.sin(angle) + dz * Math.cos(angle)) / LETTER.height + 0.5) * PAPER.height,
  }
}
const isOnPaper = ({ x, y }: Point) => x >= 0 && x <= PAPER.width && y >= 0 && y <= PAPER.height

/** A texture that only uploads the part that was drawn on. The whole page is too big to upload every frame. */
const pageTexture = (renderer: WebGLRenderer, page: HTMLCanvasElement) => {
  const texture = new CanvasTexture(page)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  const pen = document.createElement('canvas').getContext('2d')!
  const scale = page.width / PAPER.width
  /** How far the crayon's marks reach past its path, in points. */
  const REACH = 9
  return {
    texture,
    redraw(from: Point, to: Point) {
      const [left, top] = [Math.min(from.x, to.x), Math.min(from.y, to.y)].map(n => Math.max(0, Math.floor((n - REACH) * scale))) as [number, number]
      const [right, bottom] = [Math.min(page.width, Math.ceil((Math.max(from.x, to.x) + REACH) * scale)), Math.min(page.height, Math.ceil((Math.max(from.y, to.y) + REACH) * scale))]
      const [width, height] = [right - left, bottom - top]
      if (width <= 0 || height <= 0) return
      Object.assign(pen.canvas, { width, height })
      pen.drawImage(page, left, top, width, height, 0, 0, width, height)
      const patch = new CanvasTexture(pen.canvas)
      patch.colorSpace = SRGBColorSpace
      renderer.copyTextureToTexture(patch, texture, null, new Vector2(left, page.height - bottom))
      patch.dispose()
    },
  }
}

const loadCrayons = async () => {
  const set = await model('crayonSet')
  const parts = new Map<string, Mesh>()
  set.traverse(part => { if (part instanceof Mesh) parts.set((part.material as MeshStandardMaterial).name, part) })
  const box = new Mesh(parts.get('CrayonsBox')!.geometry.clone(), parts.get('CrayonsBox')!.material)
  box.geometry.computeBoundingBox()
  const { min, max } = box.geometry.boundingBox!
  box.geometry.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2)
  const crayons = colours.map(crayon => {
    const { name, tint } = WAX[crayon]
    const found = parts.get(name)
    if (!found) throw new Error(`No ${crayon} crayon in this box`)
    const geometry = found.geometry.clone()
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox!
    // Its tip goes to the origin, and the rest of it points along +y.
    geometry.translate(-(min.x + max.x) / 2, -max.y, -(min.z + max.z) / 2).rotateZ(Math.PI)
    const material = (found.material as MeshStandardMaterial).clone()
    if (tint) material.color.setRGB(...tint)
    const mesh = new Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    return { crayon, mesh, long: max.y - min.y }
  })
  return { box, crayons }
}

/** The way a held crayon leans, from its tip to its end. */
const LEANS = new Vector3(0.55, 0.9, 0.5).normalize()
const LEANING = { above: 0.34, pitch: -71, fov: 32, seconds: 0.75 }
/** How much of the table shows from top to bottom while leaning in, in metres. */
const SHOWN = 2 * LEANING.above * Math.tan(degToRad(LEANING.fov / 2))

/** The report and the crayons. Leaning in turns the mouse into the crayon. */
export const buildDesk = async (renderer: WebGLRenderer) => {
  const [report, { box, crayons }] = await Promise.all([loadReport(), loadCrayons()])
  const group = new Group()
  const pages = {} as Record<Sheet, ReturnType<typeof pageTexture>>
  for (const sheet of SHEETS) {
    pages[sheet] = pageTexture(renderer, report.canvases[sheet])
    const paper = new Mesh(new PlaneGeometry(LETTER.width, LETTER.height).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: pages[sheet].texture, color: '#b5b1a6', roughness: 0.92 }))
    const { x, z, turn } = SHEET_AT[sheet]
    paper.position.set(x, SURFACE, z)
    paper.rotation.y = degToRad(turn)
    paper.receiveShadow = true
    group.add(paper)
  }
  box.position.set(0.03, TABLE.top + 0.0055, 0.02)
  box.rotation.set(-Math.PI / 2, 0, degToRad(-9))
  box.castShadow = box.receiveShadow = true
  group.add(box, ...crayons.map(({ mesh }) => mesh))

  const reset = () => ({
    sheet: 'facts' as Sheet, tip: { x: SHEET_AT.facts.x, z: SHEET_AT.facts.z - 0.05 }, held: 'red' as Crayon, hover: undefined as Crayon | undefined,
    line: undefined as Sheet | undefined, signature: UNSIGNED as Signature, pressed: 0, hasMoved: true, view: new Vector3(SHEET_AT.facts.x, 0, SHEET_AT.facts.z), speed: 0,
  })
  let now = reset()
  const lean: Lean = { eye: new Vector3(), pitch: LEANING.pitch, fov: LEANING.fov, seconds: LEANING.seconds }

  const placeEye = (seconds: number) => {
    const { x, z } = SHEET_AT[now.sheet]
    const wanted = new Vector3(x + (now.tip.x - x) * 0.4, 0, z + (now.tip.z - z) * 0.5)
    now.view.lerp(wanted, 1 - Math.exp(-7 * seconds))
    const back = LEANING.above / Math.tan(degToRad(-LEANING.pitch))
    lean.eye.set(now.view.x, TABLE.top + LEANING.above, now.view.z + back)
  }

  const isOver = (crayon: Crayon) => {
    const { x, z, turn } = homeOf(crayon)
    const [dx, dz, angle] = [now.tip.x - x, now.tip.z - z, degToRad(turn)]
    return Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle)) < 0.048 && Math.abs(dx * Math.sin(angle) + dz * Math.cos(angle)) < 0.013
  }

  const up = new Vector3(0, 1, 0)
  /** `glance` runs from 0 when the player sits back to 1 when they have leaned in. */
  const placeCrayons = (seconds: number, glance: number) => {
    const before = crayons.map(({ mesh }) => mesh.position.clone())
    const ease = seconds === 0 ? 1 : 1 - Math.exp(-16 * seconds)
    const isPicked = glance > 0.35
    for (const { crayon, mesh, long } of crayons) {
      const { x, z, turn } = homeOf(crayon)
      const isHeld = isPicked && crayon === now.held
      if (isHeld) {
        const at = new Vector3(now.tip.x, SURFACE + 0.006 * (1 - now.pressed), now.tip.z)
        const way = LEANS.clone().add(new Vector3(now.speed * 0.05, 0, 0)).normalize()
        mesh.position.lerp(at, mesh.position.distanceTo(at) > 0.02 ? ease : 1)
        mesh.quaternion.slerp(new Quaternion().setFromUnitVectors(up, way), ease)
        continue
      }
      // On its side, with its tip to the left.
      const lying = new Quaternion().setFromAxisAngle(up, degToRad(turn)).multiply(new Quaternion().setFromUnitVectors(up, new Vector3(1, 0, 0)))
      const tip = new Vector3(-long / 2, 0, 0).applyAxisAngle(up, degToRad(turn))
      mesh.position.lerp(new Vector3(x + tip.x, TABLE.top + WIDE / 2 + (now.hover === crayon ? 0.006 : 0), z + tip.z), ease)
      mesh.quaternion.slerp(lying, ease)
    }
    now.hasMoved = crayons.some(({ mesh }, i) => mesh.position.distanceTo(before[i]!) > 1e-5)
  }

  const draw = (from: { x: number; z: number }, to: { x: number; z: number }, seconds: number) => {
    const sheet = now.line!
    const [a, b] = [onSheet(sheet, from), onSheet(sheet, to)]
    const far = Math.hypot(b.x - a.x, b.y - a.y)
    if (far < 0.4) return false
    // A slow crayon presses harder.
    const pressure = 1 / (1 + far / Math.max(0.001, seconds) / 1000 * 3.4)
    report.draw(sheet, a, b, CRAYONS[now.held], pressure)
    pages[sheet].redraw(a, b)
    now.signature = drag(now.signature, a, b)
    return true
  }

  return {
    group,
    lean,
    /** Whether the report has been signed, which ends the dream. */
    get isSigned() { return isSigned(now.signature) },
    /** Whether a crayon is on the move. */
    get isMoving() { return now.hasMoved },
    /** How fast the crayon is rubbing on the paper, in metres a second. */
    get rubbing() { return now.line ? Math.abs(now.speed) : 0 },
    /** Puts the crayons back and blanks the report. */
    begin() {
      now = reset()
      report.reset()
      for (const sheet of SHEETS) pages[sheet].texture.needsUpdate = true
      placeEye(0)
      placeCrayons(0, 0)
    },
    /** Returns whether the player has just put a crayon down. */
    update(seconds: number, player: PlayerFor<(typeof DESK_ACTIONS)[number]>): boolean {
      const wasLeaning = player.isLookingDown
      const had = now.held
      if (player.take('lean in') > 0) player.isLookingDown = true
      if (player.take('sit back') > 0) player.isLookingDown = false
      const turns = player.take('page left') + player.take('page right')
      if (player.isLookingDown && turns % 2 === 1) {
        const next = SHEETS[(SHEETS.indexOf(now.sheet) + 1) % SHEETS.length]!
        now.tip.x += SHEET_AT[next].x - SHEET_AT[now.sheet].x
        now.sheet = next
        now.line = undefined
        now.signature = lift(now.signature)
      }
      const slid = player.takeSlide()
      const clicks = player.take('draw')
      const isReady = player.isLookingDown && player.glance > 0.9
      const scale = SHOWN / innerHeight
      const before = { ...now.tip }
      if (isReady) {
        const { x, z } = SHEET_AT[now.sheet]
        // The crayon can reach its own sheet and the other crayons, but not the other sheet.
        const [left, right] = now.sheet === 'facts' ? [x - 0.13, 0.05] : [-0.05, x + 0.13]
        now.tip.x = clamp(now.tip.x + slid.x * scale, left, right)
        now.tip.z = clamp(now.tip.z + slid.y * scale, z - 0.16, z + 0.16)
      }
      now.speed += ((seconds > 0 ? Math.hypot(now.tip.x - before.x, now.tip.z - before.z) / seconds : 0) * Math.sign(now.tip.x - before.x || 1) - now.speed) * (1 - Math.exp(-12 * seconds))
      now.hover = isReady && !now.line ? colours.find(crayon => crayon !== now.held && isOver(crayon)) : undefined
      if (isReady && clicks > 0) {
        const point = onSheet(now.sheet, now.tip)
        if (now.hover) now.held = now.hover
        else if (isOnPaper(point)) {
          now.line = now.sheet
          now.signature = press(now.signature, now.sheet, point)
          const dot = { x: now.tip.x + 0.0003, z: now.tip.z }
          report.draw(now.sheet, point, onSheet(now.sheet, dot), CRAYONS[now.held], 0.8)
          pages[now.sheet].redraw(point, point)
        }
      }
      if (now.line && !draw(before, now.tip, seconds)) Object.assign(now.tip, before)
      if (now.line && (!isReady || !player.isDoing('draw'))) {
        now.line = undefined
        now.signature = lift(now.signature)
      }
      now.signature = wait(now.signature, seconds)
      now.pressed += ((now.line ? 1 : 0) - now.pressed) * (1 - Math.exp(-30 * seconds))
      placeEye(seconds)
      player.lean = lean
      placeCrayons(seconds, player.glance)
      return now.held !== had || (wasLeaning && !player.isLookingDown)
    },
  }
}
