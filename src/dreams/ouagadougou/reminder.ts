import { mdiAirplaneLanding, mdiCalendarBlank, mdiChevronDown, mdiMapMarkerOutline } from '@mdi/js'
import { CanvasTexture, Color, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type PerspectiveCamera } from 'three'
import { icon, loadPen, pill, write, type Pen } from '../../engine/pen.ts'
import { notify } from '../../engine/sound.ts'
import { REMINDER } from './metro-plan.ts'

const INK = { card: '#1d2430', quiet: '#2b3443', text: '#eef1f6', soft: '#aab4c4', flight: '#3f7c86', onFlight: '#e9fbfd', meeting: '#ffb98a', onMeeting: '#3a1c08', now: '#ff8a5c' } as const
/** In pixels of the picture. */
const SIZE = { wide: 760, tall: 800 } as const
const CARD = { left: 20, top: 16, wide: 720, tall: 760, round: 56 } as const
/** Where the events start along x. The date is to their left. */
const LEFT = 186

type Row = { draw(pen: Pen): void }
/** Today, from top to bottom. */
const plan = (today: Date): Row[] => {
  const right = CARD.left + CARD.wide - 36
  const wide = right - LEFT
  return [
    { draw(pen) {
      icon(pen, mdiCalendarBlank, 88, 88, 50, INK.soft)
      const month = today.toLocaleString('en', { month: 'long' })
      write(pen, month, LEFT, 106, { size: 50, colour: INK.text, weight: 500 })
      icon(pen, mdiChevronDown, LEFT + pen.measureText(month).width + 34, 90, 42, INK.soft)
    } },
    { draw(pen) {
      write(pen, today.toLocaleString('en', { weekday: 'short' }), 98, 196, { size: 32, colour: INK.meeting, weight: 600, align: 'center' })
      pill(pen, 56, 210, 84, 84, 42, INK.meeting)
      write(pen, `${today.getDate()}`, 98, 267, { size: 42, colour: INK.onMeeting, weight: 600, align: 'center' })
      pill(pen, LEFT, 164, wide, 168, 32, INK.flight)
      icon(pen, mdiAirplaneLanding, LEFT + 54, 222, 48, INK.onFlight)
      write(pen, 'CDG – OUA', LEFT + 96, 236, { size: 44, colour: INK.onFlight, weight: 600 })
      write(pen, '04:45 – 10:15, landed', LEFT + 30, 300, { size: 36, colour: INK.onFlight })
    } },
    { draw(pen) {
      pill(pen, LEFT, 372, wide, 5, 2.5, INK.now)
      pill(pen, LEFT - 13, 361, 27, 27, 13.5, INK.now)
      write(pen, '11:00', LEFT - 30, 386, { size: 34, colour: INK.now, weight: 600, align: 'right' })
    } },
    { draw(pen) {
      pill(pen, LEFT, 416, wide, 250, 32, INK.meeting)
      write(pen, 'Mtg. with President', LEFT + 30, 482, { size: 48, colour: INK.onMeeting, weight: 650 })
      write(pen, '12:00 – 13:00', LEFT + 30, 540, { size: 38, colour: INK.onMeeting })
      pill(pen, LEFT + 28, 572, 230, 66, 33, INK.onMeeting)
      write(pen, 'in 1 hour', LEFT + 143, 618, { size: 38, colour: INK.meeting, weight: 600, align: 'center' })
      icon(pen, mdiMapMarkerOutline, right - 62, 606, 52, INK.onMeeting)
    } },
    { draw(pen) { pill(pen, CARD.left + CARD.wide / 2 - 70, 712, 140, 10, 5, INK.quiet) } },
  ]
}

/** In seconds. Each row follows the one above it by `stagger`. */
const TIMES = { ...REMINDER, opens: 0.55, closes: 0.28, stagger: 0.06, row: 0.3 } as const
/** Starts fast and lands softly, like Material's animations for things coming on screen. */
const settle = (t: number) => 1 - (1 - MathUtils.clamp(t, 0, 1)) ** 4
const rush = (t: number) => MathUtils.clamp(t, 0, 1) ** 3
/** Metres in front of the eye. */
const AWAY = 0.5
/** As a share of the height of the screen. */
const [TALL, MARGIN] = [0.44, 0.035]

/** A calendar that drops down in the top left corner of the screen, with a reminder about the meeting. */
export const buildReminder = async () => {
  await loadPen()
  const canvas = Object.assign(document.createElement('canvas'), { width: SIZE.wide, height: SIZE.tall })
  const pen = canvas.getContext('2d')!
  const rows = plan(new Date())
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 8
  /** `open` is how far down the card has come, from 0 to 1. `since` is seconds since it started to open. */
  const draw = (open: number, since: number) => {
    pen.clearRect(0, 0, SIZE.wide, SIZE.tall)
    pen.save()
    const tall = Math.max(CARD.round * 2, CARD.tall * open)
    Object.assign(pen, { globalAlpha: Math.min(1, open * 5), shadowColor: 'rgba(0,0,0,0.45)', shadowBlur: 18 })
    pill(pen, CARD.left, CARD.top, CARD.wide, tall, CARD.round, INK.card)
    pen.shadowColor = 'transparent'
    pen.beginPath()
    pen.roundRect(CARD.left, CARD.top, CARD.wide, tall, CARD.round)
    pen.clip()
    rows.forEach((row, i) => {
      const come = settle((since - 0.08 - i * TIMES.stagger) / TIMES.row)
      pen.save()
      pen.globalAlpha *= come
      pen.translate(0, -36 * (1 - come))
      row.draw(pen)
      pen.restore()
    })
    pen.restore()
    picture.needsUpdate = true
  }

  const panel = new Mesh(new PlaneGeometry(SIZE.wide / SIZE.tall, 1), new MeshBasicMaterial({ map: picture, transparent: true, depthTest: false, depthWrite: false, color: new Color(1.15, 1.15, 1.15) }))
  panel.renderOrder = 20
  let clock = 0
  let drawn = -1
  return {
    panel,
    /** Starts it over. If `isOver`, it doesn't show again. */
    reset(isOver: boolean) { clock = isOver ? TIMES.to + 1 : 0 },
    /** Call it once the eye is where it will be drawn from. */
    update(seconds: number, eye: PerspectiveCamera) {
      if (clock < TIMES.from - 0.12 && clock + seconds >= TIMES.from - 0.12) notify()
      clock += seconds
      const since = clock - TIMES.from
      panel.visible = since > 0 && clock < TIMES.to + TIMES.closes
      if (!panel.visible) return
      const open = settle(since / TIMES.opens) * (1 - rush((clock - TIMES.to) / TIMES.closes))
      // The card is only redrawn while it moves.
      const pose = since < 1 || clock > TIMES.to ? clock : 1
      if (pose !== drawn) draw(open, since)
      drawn = pose
      const screen = 2 * AWAY * Math.tan(MathUtils.degToRad(eye.fov / 2))
      const [tall, wide] = [screen * TALL, screen * TALL * SIZE.wide / SIZE.tall]
      panel.scale.setScalar(tall)
      panel.quaternion.copy(eye.quaternion)
      panel.position.set(-screen * eye.aspect / 2 + screen * MARGIN + wide / 2, screen / 2 - screen * MARGIN - tall / 2, -AWAY).applyQuaternion(eye.quaternion).add(eye.position)
    },
  }
}
