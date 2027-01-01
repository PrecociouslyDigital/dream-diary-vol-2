import font from '@fontsource/share-tech-mono/files/share-tech-mono-latin-400-normal.woff2?url'
import { CanvasTexture, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { use } from '../../engine/assets.ts'

/** Real neighbourhoods, in the order a train would reach them from the south. The city has no metro, so the line is made up. */
const STOPS = ['Ouaga 2000', 'Patte d’Oie', 'Aéroport', 'Koulouba', 'Paspanga', 'Nemnin', 'Larlé', 'Tampouy'] as const
const HERE = 'Nemnin' satisfies (typeof STOPS)[number]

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

const SCREEN = { wide: 2048, tall: 300 } as const
const [CREAM, RED, DIM] = ['#fff1d6', '#ff5a48', '#8f8674'] as const
const drawScreen = (title: string, isHere: boolean) => canvasOf(SCREEN.wide, SCREEN.tall, pen => {
  pen.fillStyle = '#0d1012'
  pen.fillRect(0, 0, SCREEN.wide, SCREEN.tall)
  const write = (text: string, x: number, y: number, size: number, fillStyle: string, textAlign: CanvasTextAlign = 'left') => {
    Object.assign(pen, { font: `${size}px "${FONT}"`, fillStyle, textAlign, textBaseline: 'alphabetic' })
    pen.fillText(text, x, y)
  }
  write(title, 40, 180, 98, CREAM)
  const [from, to, y] = [1030, 1930, 175]
  const at = (i: number) => from + (to - from) * i / (STOPS.length - 1)
  const here = STOPS.indexOf(HERE)
  for (const [a, b, colour] of [[from, at(isHere ? here : here - 0.5), DIM], [at(isHere ? here : here - 0.5), to, RED]] as const) {
    pen.fillStyle = colour
    pen.fillRect(a, y - 6, b - a, 12)
  }
  STOPS.forEach((stop, i) => {
    const [isNext, x] = [i === here, at(i)]
    pen.beginPath()
    pen.arc(x, y, isNext ? 20 : 13, 0, Math.PI * 2)
    pen.fillStyle = isNext ? CREAM : '#0d1012'
    pen.fill()
    Object.assign(pen, { strokeStyle: i < here ? DIM : RED, lineWidth: 8 })
    pen.stroke()
    // Neighbours take turns above and below the line, so that their names fit.
    write(stop, x, i % 2 === 0 ? y + 70 : y - 42, isNext ? 52 : 38, isNext ? CREAM : i < here ? DIM : CREAM, 'center')
  })
})

/** A screen over the train's doors with the next stop and a map of the line. It faces +z. */
export const buildScreens = async (): Promise<{ screen: Group; arrive(hasArrived: boolean): void }> => {
  await loadLettering()
  const [next, here] = [drawScreen(`Next stop: ${HERE}`, false), drawScreen(HERE, true)]
  const face = new MeshBasicMaterial({ map: next, color: new Color(1.25, 1.25, 1.25) })
  const [wide, tall] = [1.75, 1.75 * SCREEN.tall / SCREEN.wide]
  const glass = new Mesh(new PlaneGeometry(wide, tall), face)
  glass.position.z = 0.012
  const rim = new Mesh(new PlaneGeometry(wide + 0.04, tall + 0.04), new MeshBasicMaterial({ color: '#4d3a1e', side: DoubleSide }))
  return { screen: new Group().add(rim, glass), arrive(hasArrived) { face.map = hasArrived ? here : next } }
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
