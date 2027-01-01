import font from '@fontsource/share-tech-mono/files/share-tech-mono-latin-400-normal.woff2?url'
import { CanvasTexture, Color, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type PerspectiveCamera } from 'three'
import { use } from '../../engine/assets.ts'

const FONT = 'Share Tech Mono'
const [BRIGHT, LINE, FAINT] = ['#eafcff', '#7fe9f7', '#58b4c2']
/** In pixels of the picture. */
const SIZE = { wide: 1500, tall: 800 } as const
/** Hours along the calendar. It is eleven o'clock. */
const DAY = { from: 4, to: 14, now: 11 } as const
const FLIGHT = { from: 4.75, to: 10.25 } as const
const MEETING = { from: 12, to: 13 } as const

const clock = (hour: number) => `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.round(hour % 1 * 60)).padStart(2, '0')}`

/** Thin lines and text on a dark, see-through sheet. */
const draw = (): CanvasTexture => {
  const canvas = Object.assign(document.createElement('canvas'), { width: SIZE.wide, height: SIZE.tall })
  const pen = canvas.getContext('2d')!
  pen.fillStyle = 'rgba(0,20,28,0.5)'
  pen.fillRect(12, 12, SIZE.wide - 24, SIZE.tall - 24)
  Object.assign(pen, { shadowColor: 'rgba(0,26,34,0.95)', shadowBlur: 16 })
  const write = (text: string, x: number, y: number, size: number, fillStyle: string, textAlign: CanvasTextAlign = 'left') => {
    Object.assign(pen, { font: `${size}px "${FONT}"`, fillStyle, textAlign, textBaseline: 'alphabetic' })
    pen.fillText(text, x, y)
  }
  const line = (strokeStyle: string, lineWidth: number, ...points: readonly (readonly [number, number])[]) => {
    Object.assign(pen, { strokeStyle, lineWidth })
    pen.beginPath()
    points.forEach(([x, y], i) => i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y))
    pen.stroke()
  }
  const [left, right] = [60, SIZE.wide - 60]
  for (const [x, y, dx, dy] of [[12, 12, 1, 1], [SIZE.wide - 12, 12, -1, 1], [12, SIZE.tall - 12, 1, -1], [SIZE.wide - 12, SIZE.tall - 12, -1, -1]] as const) line(LINE, 5, [x + dx * 60, y], [x, y], [x, y + dy * 60])

  write('Mtg. with President', left, 190, 130, BRIGHT)
  write(`${clock(MEETING.from)} - ${clock(MEETING.to)}`, left, 300, 76, LINE)
  write('in 1 hour', right, 300, 76, LINE, 'right')
  line(FAINT, 3, [left, 360], [right, 360])

  const at = (hour: number) => MathUtils.mapLinear(hour, DAY.from, DAY.to, left, right)
  const [top, bottom] = [490, 620]
  for (let hour = DAY.from; hour <= DAY.to; hour++) {
    line(FAINT, 3, [at(hour), bottom + 14], [at(hour), bottom + 34])
    if (hour % 2 === 0) write(`${String(hour).padStart(2, '0')}`, at(hour), bottom + 92, 52, FAINT, hour === DAY.from ? 'left' : hour === DAY.to ? 'right' : 'center')
  }
  line(FAINT, 3, [left, bottom + 14], [right, bottom + 14])
  pen.strokeStyle = LINE
  pen.lineWidth = 4
  pen.strokeRect(at(FLIGHT.from), top, at(FLIGHT.to) - at(FLIGHT.from), bottom - top)
  write('CDG - OUA', at(FLIGHT.from) + 26, top + 84, 60, LINE)
  write('landed', at(FLIGHT.to) - 26, top + 84, 60, LINE, 'right')
  pen.fillStyle = BRIGHT
  pen.fillRect(at(MEETING.from), top, at(MEETING.to) - at(MEETING.from), bottom - top)
  line(BRIGHT, 5, [at(DAY.now), top - 34], [at(DAY.now), bottom + 34])
  write(clock(DAY.now), at(DAY.now), top - 50, 56, BRIGHT, 'center')

  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 8
  return picture
}

/** When it comes and goes, in seconds. */
const TIMES = { from: 1, to: 12, fade: 0.25 } as const
/** Metres in front of the eye. It is never near enough to anything for this to show. */
const AWAY = 0.5
/** As a share of the height of the screen. */
const [TALL, MARGIN] = [0.3, 0.06]

/** A reminder about the meeting, flat in the top left corner of the screen. */
export const buildReminder = async () => {
  use('shareTechMono')
  document.fonts.add(await new FontFace(FONT, `url(${font})`).load())
  const panel = new Mesh(new PlaneGeometry(SIZE.wide / SIZE.tall, 1), new MeshBasicMaterial({ map: draw(), transparent: true, depthTest: false, depthWrite: false, color: new Color(1.7, 1.7, 1.7) }))
  panel.renderOrder = 20
  let clock = 0
  return {
    panel,
    reset() { clock = 0 },
    /** Call it once the eye is where it will be drawn from. */
    update(seconds: number, eye: PerspectiveCamera) {
      clock += seconds
      const shown = MathUtils.smoothstep(clock, TIMES.from, TIMES.from + TIMES.fade) * (1 - MathUtils.smoothstep(clock, TIMES.to, TIMES.to + TIMES.fade))
      panel.visible = shown > 0
      // It blinks once as it comes on.
      panel.material.opacity = clock > TIMES.from + 0.1 && clock < TIMES.from + 0.17 ? 0.2 : shown
      const screen = 2 * AWAY * Math.tan(MathUtils.degToRad(eye.fov / 2))
      const [tall, wide] = [screen * TALL, screen * TALL * SIZE.wide / SIZE.tall]
      panel.scale.setScalar(tall)
      panel.quaternion.copy(eye.quaternion)
      panel.position.set(-screen * eye.aspect / 2 + screen * MARGIN + wide / 2, screen / 2 - screen * MARGIN - tall / 2, -AWAY).applyQuaternion(eye.quaternion).add(eye.position)
    },
  }
}
