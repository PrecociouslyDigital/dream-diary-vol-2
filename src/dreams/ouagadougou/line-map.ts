import font from '@fontsource/share-tech-mono/files/share-tech-mono-latin-400-normal.woff2?url'
import { CanvasTexture, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { use } from '../../engine/assets.ts'

/** The last stop, the one the train is coming to, and the one after that. They are real neighbourhoods, in the order a train from the south would reach them. The city has no metro, so the line is made up. */
const [BEFORE, HERE, AFTER] = ['Paspanga', 'Nemnin', 'Larlé'] as const

const FONT = 'Share Tech Mono'
let loaded: Promise<void> | undefined
/** Loads the font for all the lettering in this dream. */
const loadLettering = (): Promise<void> => {
  use('shareTechMono')
  return loaded ??= new FontFace(FONT, `url(${font})`).load().then(face => { document.fonts.add(face) }, () => undefined)
}

const canvasOf = (width: number, height: number, draw: (pen: CanvasRenderingContext2D) => void): CanvasTexture => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  draw(canvas.getContext('2d')!)
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 8
  return picture
}

/** The picture's size in pixels. It has the shape of a window. */
const PANE = { wide: 1340, tall: 812 } as const
const LINE = { y: 612, before: 215, here: 670, after: 1125 } as const
const [CREAM, RED, DIM] = ['#fff1d6', '#ff6a55', 'rgba(255,241,214,0.5)'] as const

/** `left` is how much of the way from the last stop is left, from 1 to 0. */
const drawLine = (pen: CanvasRenderingContext2D, left: number) => {
  const { wide, tall } = PANE
  pen.clearRect(0, 0, wide, tall)
  // The glass is a little darker behind the letters.
  const tint = pen.createLinearGradient(0, 330, 0, 520)
  tint.addColorStop(0, 'rgba(10,15,18,0.04)')
  tint.addColorStop(1, 'rgba(10,15,18,0.58)')
  pen.fillStyle = tint
  pen.fillRect(0, 0, wide, tall)
  const write = (text: string, x: number, y: number, size: number, fillStyle: string) => {
    Object.assign(pen, { font: `${size}px "${FONT}"`, fillStyle, textAlign: 'center', textBaseline: 'alphabetic' })
    pen.fillText(text, x, y)
  }
  const train = LINE.here - (LINE.here - LINE.before) * left
  for (const [from, to, colour] of [[0, train, DIM], [train, wide, RED]] as const) {
    pen.fillStyle = colour
    pen.fillRect(from, LINE.y - 6, to - from, 12)
  }
  for (const [name, x, round, colour] of [[BEFORE, LINE.before, 17, DIM], [HERE, LINE.here, 28, CREAM], [AFTER, LINE.after, 17, CREAM]] as const) {
    pen.beginPath()
    pen.arc(x, LINE.y, round, 0, Math.PI * 2)
    pen.fillStyle = '#12181b'
    pen.fill()
    Object.assign(pen, { strokeStyle: x < train ? CREAM : RED, lineWidth: 8 })
    pen.stroke()
    if (name === HERE) write(name, x, LINE.y - 66, 128, colour)
    else write(name, x, LINE.y + 84, 60, colour)
  }
  pen.beginPath()
  pen.arc(train, LINE.y, 13, 0, Math.PI * 2)
  pen.fillStyle = CREAM
  pen.fill()
}

/** How many times the picture is redrawn on the way to the stop. */
const REDRAWS = 120
/** Window glass with the line printed in light on its lower half. Its UVs should cover one pane. `move` takes how much of the way to the next stop is left, from 1 to 0. */
export const buildDisplay = async (): Promise<{ glass: MeshBasicMaterial; move(left: number): void }> => {
  await loadLettering()
  const canvas = Object.assign(document.createElement('canvas'), { width: PANE.wide, height: PANE.tall })
  const pen = canvas.getContext('2d')!
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 8
  let drawn: number | undefined
  return {
    glass: new MeshBasicMaterial({ map: picture, color: new Color(1.4, 1.4, 1.4), transparent: true, depthWrite: false, side: DoubleSide }),
    move(left) {
      const step = Math.ceil(left * REDRAWS)
      if (step === drawn) return
      drawn = step
      drawLine(pen, left)
      picture.needsUpdate = true
    },
  }
}

/** The station's name in metal letters, `tall` metres high. It faces +z. */
export const buildName = async (tall: number): Promise<Mesh> => {
  await loadLettering()
  const picture = canvasOf(1024, 200, pen => {
    Object.assign(pen, { font: `190px "${FONT}"`, fillStyle: 'white', textAlign: 'center', textBaseline: 'middle' })
    pen.fillText(HERE.toUpperCase(), 512, 108)
  })
  return new Mesh(new PlaneGeometry(tall * 1024 / 200, tall), new MeshBasicMaterial({ map: picture, color: '#e0b46a', transparent: true, depthWrite: false }))
}
