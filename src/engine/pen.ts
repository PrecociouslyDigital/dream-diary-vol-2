import latin from '@fontsource-variable/google-sans-flex/files/google-sans-flex-latin-wght-normal.woff2?url'
import { use } from './assets.ts'

const FONT = 'Google Sans Flex Variable'
/** A CSS font for text on a canvas. */
export const font = (weight: number, size: number) => `${weight} ${size}px "${FONT}", Roboto, Arial, sans-serif`

let loaded: Promise<void> | undefined
/** Call it before drawing any text on a canvas with `write`. Some sites that embed the game block fonts, and the text then uses the player's own. */
export const loadPen = (): Promise<void> => {
  use('googleSansFlex')
  use('materialDesignIcons')
  return loaded ??= new FontFace(FONT, `url(${latin})`, { weight: '1 1000' }).load().then(face => { document.fonts.add(face) }, () => undefined)
}

export type Pen = CanvasRenderingContext2D
/** Draws one of the Material Design icons, centred on `x` and `y`. */
export const icon = (pen: Pen, path: string, x: number, y: number, size: number, colour: string) => {
  pen.save()
  pen.translate(x - size / 2, y - size / 2)
  pen.scale(size / 24, size / 24)
  pen.fillStyle = colour
  pen.fill(new Path2D(path))
  pen.restore()
}
/** Fills a rectangle with round corners. `x` and `y` are its top left. */
export const pill = (pen: Pen, x: number, y: number, width: number, height: number, radius: number, colour: string) => {
  pen.fillStyle = colour
  pen.beginPath()
  pen.roundRect(x, y, width, height, radius)
  pen.fill()
}
/** Writes one line of text, with its baseline at `y`. */
export const write = (pen: Pen, text: string, x: number, y: number, { size, colour, weight = 400, align = 'left' }: { size: number; colour: string; weight?: number; align?: CanvasTextAlign }) => {
  pen.font = font(weight, size)
  pen.fillStyle = colour
  pen.textAlign = align
  pen.fillText(text, x, y)
}
