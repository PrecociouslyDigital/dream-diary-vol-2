import latin from '@fontsource-variable/google-sans-flex/files/google-sans-flex-latin-wght-normal.woff2?url'
import {
  CanvasTexture, CircleGeometry, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, Scene, Shape, ShapeGeometry, SRGBColorSpace, type Object3D,
} from 'three'
import { use } from '../../engine/assets.ts'
import type { Carried } from '../../engine/dream.ts'
import { SCREEN, type Point } from './app.ts'
import { buildScreen, drawPlaceholders, drawToast, FONT, PLACEHOLDERS, SEARCHING } from './screen.ts'

/** Metres. */
const BODY = { width: 0.0755, thick: 0.0082, bezel: 0.0022 }
const SEEN = { width: BODY.width - BODY.bezel * 2, height: (BODY.width - BODY.bezel * 2) * SCREEN.height / SCREEN.width }
const ROUND = SCREEN.corner / SCREEN.width * SEEN.width

const rounded = (width: number, height: number, corner: number) => {
  const [x, y] = [width / 2 - corner, height / 2 - corner]
  const shape = new Shape()
  for (const [cx, cy, turn] of [[x, y, 0], [-x, y, 90], [-x, -y, 180], [x, -y, 270]] as const) shape.absarc(cx, cy, corner, turn * Math.PI / 180, (turn + 90) * Math.PI / 180)
  return shape.closePath()
}

const texture = (canvas: HTMLCanvasElement) => {
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 8
  return picture
}

/** Something drawn over the screen, in the screen's pixels. */
const overScreen = (lift: number) => {
  const pixels = new Group()
  pixels.scale.setScalar(SEEN.width / SCREEN.width)
  pixels.position.z = lift
  return pixels
}

/** Placeholders for details that never load. They pulse by changing how see-through they are, which is cheaper than redrawing the screen. */
const buildLoading = (screen: ReturnType<typeof buildScreen>) => {
  const shapes = texture(drawPlaceholders())
  shapes.wrapT = RepeatWrapping
  const look = { color: '#5a5d62', transparent: true }
  const details = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ ...look, map: shapes }))
  const grey = new MeshBasicMaterial(look)
  const shape = (width: number, height: number, corner: number) => new Mesh(new ShapeGeometry(rounded(width, height, corner)), grey)
  const summary = SEARCHING.summary.map(({ y, width, height }) => ({ y: y + height / 2, width, part: shape(width, height, height / 2 - 3) }))
  const buttons = shape(SEARCHING.buttons.width, SEARCHING.buttons.height, SEARCHING.buttons.height / 2)
  const put = (part: Object3D, width: number, y: number) => part.position.set(42 + width / 2 - SCREEN.width / 2, SCREEN.height / 2 - y, 0)
  put(buttons, SEARCHING.buttons.width, SEARCHING.buttons.y + SEARCHING.buttons.height / 2)
  const pixels = overScreen(0.0005)
  pixels.add(details, buttons, ...summary.map(({ part }) => part))
  const pulse = (clock: number) => { details.material.opacity = grey.opacity = 0.62 + 0.38 * Math.cos(clock * Math.PI * 2 / 1.7) }
  return {
    pixels,
    update(clock: number) {
      const seen = screen.placeholders
      pulse(clock)
      const line = seen?.summary
      buttons.visible = seen?.isSearching ?? false
      for (const { y, width, part } of summary) {
        part.visible = line !== undefined
        if (line !== undefined) put(part, width, line + y)
      }
      details.visible = seen !== undefined && seen.top < seen.bottom
      if (!seen || !details.visible) return
      const height = seen.bottom - seen.top
      details.scale.set(SCREEN.width, height, 1)
      details.position.y = SCREEN.height / 2 - seen.top - height / 2
      shapes.repeat.y = height / PLACEHOLDERS
      shapes.offset.y = 1 - (seen.scrolled % PLACEHOLDERS + height) / PLACEHOLDERS
    },
  }
}

/** The message sits over the placeholders. */
const buildToast = (screen: ReturnType<typeof buildScreen>) => {
  const { canvas, y } = drawToast()
  const message = new Mesh(new PlaneGeometry(canvas.width, canvas.height), new MeshBasicMaterial({ map: texture(canvas), transparent: true }))
  message.position.y = SCREEN.height / 2 - y
  message.renderOrder = 1
  const pixels = overScreen(0.0006)
  pixels.add(message)
  return {
    pixels,
    update() {
      message.visible = screen.toast > 0
      message.material.opacity = screen.toast
    },
  }
}

/** A faint dot where the finger is, which the mouse moves around the screen. */
const buildTouch = () => {
  const dot = new Mesh(new CircleGeometry(30, 32), new MeshBasicMaterial({ color: 'white', transparent: true }))
  dot.renderOrder = 2
  const pixels = overScreen(0.0008)
  pixels.add(dot)
  const at = { x: 0, y: 0 }
  let pressed = 0
  const place = () => {
    dot.position.set(at.x - SCREEN.width / 2, SCREEN.height / 2 - at.y, 0)
    dot.scale.setScalar(1 - pressed * 0.3)
    dot.material.opacity = 0.32 + pressed * 0.4
  }
  const touch = {
    pixels, at,
    reset() { Object.assign(at, { x: 560, y: 1150 }); pressed = 0; place() },
    move(x: number, y: number) {
      at.x = MathUtils.clamp(at.x + x * 1.6, 0, SCREEN.width)
      at.y = MathUtils.clamp(at.y + y * 1.6, 0, SCREEN.height)
    },
    press() { pressed = 1 },
    update(seconds: number) { pressed = Math.max(0, pressed - seconds * 5); place() },
  }
  touch.reset()
  return touch
}

const buildHandset = (picture: CanvasTexture) => {
  const handset = new Group()
  const edge = 0.0012
  const body = new ExtrudeGeometry(rounded(BODY.width - edge * 2, SEEN.height + BODY.bezel * 2 - edge * 2, ROUND + BODY.bezel - edge), { depth: BODY.thick - edge * 2, bevelSize: edge, bevelThickness: edge, bevelSegments: 4, curveSegments: 16 })
  body.translate(0, 0, -BODY.thick + edge)
  const face = new ShapeGeometry(rounded(SEEN.width, SEEN.height, ROUND), 16)
  const [position, uv] = [face.getAttribute('position'), face.getAttribute('uv')]
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / SEEN.width + 0.5, position.getY(i) / SEEN.height + 0.5)
  const screen = new Mesh(face, new MeshBasicMaterial({ map: picture }))
  screen.position.z = 0.0003
  handset.add(new Mesh(body, new MeshStandardMaterial({ color: '#1c1d20', roughness: 0.35, metalness: 0.4 })), screen)
  return handset
}

/** Metres from the eye, when the dreamer looks right at it. */
const AWAY = 0.252
/** How far the dreamer turns their head to look at it, in degrees. */
const TURN = 62

/** Pixels a finger can slide and still count as a tap. */
const SLIP = 16

/** The dreamer's phone. Nobody is holding it. */
export const loadPhone = async () => {
  use('googleSansFlex')
  use('materialDesignIcons')
  const font = new FontFace(FONT, `url(${latin})`, { weight: '1 1000' })
  // Some sites that embed the game block fonts. The screen then uses the player's own.
  await font.load().then(() => document.fonts.add(font), () => undefined)
  const screen = buildScreen()
  const picture = texture(screen.canvas)
  const loading = buildLoading(screen)
  const toast = buildToast(screen)
  screen.update(0, 0)

  const held = new Group()
  const touch = buildTouch()
  held.add(buildHandset(picture), loading.pixels, toast.pixels, touch.pixels)
  const scene = new Scene()
  const sun = new DirectionalLight('#ffe9cf', 2.6)
  sun.position.set(0.6, 1, 0.5)
  const neck = new Group()
  neck.add(held)
  scene.add(neck, sun, new HemisphereLight('#cfdcec', '#6b5a4c', 1.5))

  let finger: { from: Point; slipped: number } | undefined
  let clock = 0
  let metresWalked = 0
  const carried: Carried = {
    scene,
    /** The phone stays where it is while the dreamer's head turns, so it comes into view from below. */
    update(seconds, glance) {
      clock += seconds
      held.visible = glance > 0
      neck.rotation.x = MathUtils.degToRad((glance - 1) * TURN)
      held.position.set(0, Math.sin(clock * 1.3) * 0.0012, -AWAY)
      held.rotation.z = MathUtils.degToRad(Math.sin(clock * 0.9) * 0.4)
      loading.update(clock)
      toast.update()
      touch.update(seconds)
      if (glance > 0 && screen.update(seconds, metresWalked)) picture.needsUpdate = true
    },
  }
  carried.update(0, 0)
  return {
    carried,
    get hasStarted() { return screen.hasStarted },
    /** The dot on the map moves as the player does. */
    walkTo(metres: number) { metresWalked = metres },
    /** Passes on what the mouse did. A press that doesn't slide is a tap. */
    handle({ clicks, isPressing, slid, notches }: { clicks: number; isPressing: boolean; slid: { x: number; y: number }; notches: number }) {
      if (clicks > 0) finger = { from: { ...touch.at }, slipped: 0 }
      const before = { ...touch.at }
      touch.move(slid.x, slid.y)
      const by = { x: touch.at.x - before.x, y: touch.at.y - before.y }
      screen.turn(touch.at, notches)
      if (!finger) return
      finger.slipped += Math.hypot(by.x, by.y)
      touch.press()
      if (finger.slipped > SLIP) screen.drag(finger.from, by)
      if (isPressing) return
      if (finger.slipped > SLIP) screen.letGo()
      else screen.tap(finger.from)
      finger = undefined
    },
    reset() {
      finger = undefined
      screen.reset()
      touch.reset()
    },
  }
}
