import font from '@fontsource/share-tech-mono/files/share-tech-mono-latin-400-normal.woff2?url'
import { CanvasTexture, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { use } from '../../engine/assets.ts'

/** Real neighbourhoods, in the order a train would reach them from the south, with their latitude and longitude. The city has no metro, so the line is made up. */
const STOPS = [
  ['Ouaga 2000', 12.3061, -1.5029], ['Patte d’Oie', 12.3276, -1.5153], ['Aéroport', 12.3504, -1.5124], ['Koulouba', 12.366, -1.515],
  ['Paspanga', 12.3791, -1.5202], ['Nemnin', 12.3875, -1.531], ['Larlé', 12.3749, -1.5409], ['Tampouy', 12.3899, -1.5769],
] as const
const HERE = 'Nemnin' satisfies (typeof STOPS)[number][0]
const NEXT = STOPS.findIndex(([name]) => name === HERE)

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

const SCREEN = { wide: 1024, tall: 150 } as const
const drawScreen = (title: string) => canvasOf(SCREEN.wide, SCREEN.tall, pen => {
  pen.fillStyle = '#0d1012'
  pen.fillRect(0, 0, SCREEN.wide, SCREEN.tall)
  Object.assign(pen, { font: `96px "${FONT}"`, fillStyle: '#fff1d6', textAlign: 'center', textBaseline: 'middle' })
  pen.fillText(title, SCREEN.wide / 2, SCREEN.tall / 2 + 4)
})

/** A screen over the train's doors with the next stop. It faces +z. */
export const buildScreens = async (): Promise<{ screen: Group; arrive(hasArrived: boolean): void }> => {
  await loadLettering()
  const [next, here] = [drawScreen(`Next stop: ${HERE}`), drawScreen(HERE)]
  const face = new MeshBasicMaterial({ map: next, color: new Color(1.25, 1.25, 1.25) })
  const [wide, tall] = [1.14, 1.14 * SCREEN.tall / SCREEN.wide]
  const glass = new Mesh(new PlaneGeometry(wide, tall), face)
  glass.position.z = 0.012
  const rim = new Mesh(new PlaneGeometry(wide + 0.04, tall + 0.04), new MeshBasicMaterial({ color: '#4d3a1e', side: DoubleSide }))
  return { screen: new Group().add(rim, glass), arrive(hasArrived) { face.map = hasArrived ? here : next } }
}

/** The size of the window map's picture, in pixels. */
const GLASS = { wide: 1280, tall: 720, edge: 165 } as const
const [LINE, FAINT, GLOW] = ['#8ff0ff', 'rgba(120,225,240,0.28)', '#ffffff'] as const
/** Where a latitude and longitude land on the window. North is to the right, so that the line fits. */
const spotOf = (north: number, east: number): readonly [number, number] => [
  GLASS.edge + (north - 12.3061) / (12.3899 - 12.3061) * (GLASS.wide - GLASS.edge * 2), GLASS.tall - 150 - (-1.5029 - east) / (1.5769 - 1.5029) * (GLASS.tall - 290),
]

/** `left` is how much of the way from the last stop is left, from 1 to 0. */
const drawRoute = (pen: CanvasRenderingContext2D, left: number) => {
  const { wide, tall } = GLASS
  pen.clearRect(0, 0, wide, tall)
  pen.fillStyle = 'rgba(6,18,24,0.42)'
  pen.beginPath()
  pen.roundRect(0, 0, wide, tall, 150)
  pen.fill()
  pen.save()
  pen.clip()
  const stroke = (strokeStyle: string, lineWidth: number, points: readonly (readonly [number, number])[]) => {
    Object.assign(pen, { strokeStyle, lineWidth, lineJoin: 'round', lineCap: 'round' })
    pen.beginPath()
    for (const [x, y] of points) pen.lineTo(x, y)
    pen.stroke()
  }
  // The city as a net of fine lines, pinched together around the centre.
  const bend = (x: number, y: number): readonly [number, number] => {
    const [dx, dy] = [x - wide * 0.72, y - tall * 0.52]
    const pull = 0.34 * Math.exp(-(dx * dx + dy * dy) / 90000)
    return [x - dx * pull, y - dy * pull]
  }
  for (let x = -40; x <= wide + 40; x += 64) stroke(FAINT, 1.6, Array.from({ length: 31 }, (_, i) => bend(x, i / 30 * tall)))
  for (let y = -20; y <= tall + 20; y += 64) stroke(FAINT, 1.6, Array.from({ length: 51 }, (_, i) => bend(i / 50 * wide, y)))

  const spots = STOPS.map(([, north, east]) => spotOf(north, east))
  // Hollow, like everything else on the glass.
  stroke(LINE, 15, spots)
  pen.globalCompositeOperation = 'destination-out'
  stroke('#000', 9, spots)
  pen.globalCompositeOperation = 'source-over'
  stroke('rgba(6,18,24,0.6)', 9, spots)
  const [from, to] = [spots[NEXT - 1]!, spots[NEXT]!]
  const train = [to[0] + (from[0] - to[0]) * left, to[1] + (from[1] - to[1]) * left] as const
  stroke(GLOW, 5, [...spots.slice(0, NEXT), train])

  STOPS.forEach(([name], i) => {
    const [x, y] = spots[i]!
    const isNext = i === NEXT
    for (const [radius, width] of isNext ? [[24, 5], [38, 2.5]] as const : [[13, 4]] as const) {
      pen.beginPath()
      pen.arc(x, y, radius, 0, Math.PI * 2)
      if (radius < 30) { pen.fillStyle = 'rgba(6,18,24,0.9)'; pen.fill() }
      Object.assign(pen, { strokeStyle: isNext ? GLOW : LINE, lineWidth: width })
      pen.stroke()
    }
    // Where there is room for each name.
    const [dx, dy, textAlign] = ([[0, -38, 'center'], [0, 66, 'center'], [0, -38, 'center'], [-10, 66, 'center'], [-14, -34, 'right'], [0, 104, 'center'], [-34, 12, 'right'], [-36, 12, 'right']] as const)[i]!
    Object.assign(pen, { font: `${isNext ? 68 : 44}px "${FONT}"`, fillStyle: isNext ? GLOW : LINE, textAlign, textBaseline: 'alphabetic' })
    pen.fillText(name, x + dx, y + dy)
  })
  pen.beginPath()
  pen.arc(...train, 11, 0, Math.PI * 2)
  pen.fillStyle = GLOW
  pen.fill()
  pen.restore()
}

/** Sets how finely the train's progress is stepped. The map is only redrawn when the train reaches a new step. */
const REDRAWS = 10
/** A map of the line on see-through glass, `wide` metres across. It faces +z, and can't be seen from behind. `move` takes how much of the way to the next stop is left, from 1 to 0. */
export const buildWindowMap = async (wide: number): Promise<{ map: Mesh; move(left: number): void }> => {
  await loadLettering()
  const canvas = Object.assign(document.createElement('canvas'), { width: GLASS.wide, height: GLASS.tall })
  const pen = canvas.getContext('2d')!
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 8
  let drawn: number | undefined
  const map = new Mesh(new PlaneGeometry(wide, wide * GLASS.tall / GLASS.wide), new MeshBasicMaterial({ map: picture, color: new Color(1.5, 1.5, 1.5), transparent: true, depthWrite: false }))
  map.renderOrder = 2
  return {
    map,
    move(left) {
      const step = Math.ceil(left * REDRAWS * 12)
      if (step === drawn) return
      drawn = step
      drawRoute(pen, left)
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
