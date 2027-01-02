import type { Pen } from '../../engine/pen.ts'
import type { Point } from './form.ts'

const TILE = 256
/** A tile of paper grain, opaque where wax sticks. `height`, from 0 to 1, is the lowest spot the wax reaches. */
const grain = (height: number) => {
  const rough = Float32Array.from({ length: TILE * TILE }, () => Math.random())
  const at = (x: number, y: number) => rough[((y + TILE) % TILE) * TILE + (x + TILE) % TILE]!
  const canvas = Object.assign(document.createElement('canvas'), { width: TILE, height: TILE })
  const pen = canvas.getContext('2d')!
  const pixels = pen.createImageData(TILE, TILE)
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    let sum = 0
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) sum += at(x + dx, y + dy)
    const spot = 0.5 + (sum / 9 - 0.5) * 2.2
    pixels.data[(y * TILE + x) * 4 + 3] = Math.max(0, Math.min(1, (spot - height) * 5)) * 255
  }
  pen.putImageData(pixels, 0, 0)
  return canvas
}

/** Width of the tip, in points */
const TIP = 4.4
/** A long line is drawn in pieces of this many points, so each one fits on a small canvas. */
const PIECE = 40

/** Draws crayon onto `page`, which has `scale` pixels to a point. */
export const buildCrayon = (page: Pen, scale: number) => {
  const reach = TIP * scale
  const size = Math.ceil(PIECE * scale + reach * 2) + 1
  const scratch = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d')!
  const [skimmed, pressed] = [0.44, 0.14].map(height => scratch.createPattern(grain(height), 'repeat')!) as [CanvasPattern, CanvasPattern]
  const drawPiece = (from: Point, to: Point, colour: string, pressure: number) => {
    const [left, top] = [Math.floor(Math.min(from.x, to.x) * scale - reach), Math.floor(Math.min(from.y, to.y) * scale - reach)]
    const layer = (pattern: CanvasPattern, alpha: number, tip: number) => {
      scratch.setTransform(1, 0, 0, 1, -left, -top)
      scratch.globalCompositeOperation = 'copy'
      scratch.strokeStyle = colour
      scratch.lineCap = 'round'
      scratch.lineWidth = tip * scale
      scratch.beginPath()
      scratch.moveTo(from.x * scale, from.y * scale)
      scratch.lineTo(to.x * scale, to.y * scale)
      scratch.stroke()
      scratch.globalCompositeOperation = 'destination-in'
      scratch.fillStyle = pattern
      scratch.fillRect(left, top, size, size)
      // `darken` hides the joins where pieces overlap.
      page.globalCompositeOperation = 'darken'
      page.globalAlpha = alpha
      page.drawImage(scratch.canvas, left, top)
    }
    layer(skimmed, 0.75, TIP * (0.9 + Math.random() * 0.2))
    layer(pressed, 0.15 + pressure * 0.6, TIP * (0.6 + Math.random() * 0.15))
    page.globalAlpha = 1
    page.globalCompositeOperation = 'source-over'
  }
  /** Draws a line, in points. `pressure` runs from 0 to 1. */
  return (from: Point, to: Point, colour: string, pressure: number) => {
    const pieces = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / PIECE))
    const at = (i: number) => ({ x: from.x + (to.x - from.x) * i / pieces, y: from.y + (to.y - from.y) * i / pieces })
    for (let i = 0; i < pieces; i++) drawPiece(at(i), at(i + 1), colour, pressure)
  }
}
