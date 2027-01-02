import type { Pen } from '../../engine/pen.ts'

type Spot = readonly [x: number, y: number]
/** The right half of a standing person, from the top of the head down to between the legs. A person is 100 tall. */
const OUTLINE: readonly Spot[] = [
  [0, 0], [3.4, 0.6], [5.3, 3.4], [5.3, 7.4], [4.2, 10.8], [2.9, 12.8], [2.9, 15.2], [5.2, 17], [10, 18], [13, 20.4], [13.9, 25], [14.6, 31], [16.4, 37], [18.8, 45.5],
  [21, 48.4], [22.2, 52], [21, 55.4], [19, 55], [17.6, 51.6], [16.4, 47], [13, 39], [11.2, 32], [10, 27],
  [9.6, 32], [8.6, 38.5], [9.6, 45], [10.4, 51], [10, 60], [8.4, 71], [8.8, 78], [7.2, 88], [6.8, 93], [8.6, 97], [8.2, 99.4], [4.2, 99.4], [3, 96], [3.2, 89], [2.4, 78], [2.4, 71], [1.4, 60], [0.5, 53],
]
const DETAILS: Record<'Front' | 'Back', readonly (readonly Spot[])[]> = {
  Front: [[[2, 20], [5, 19.4], [8.4, 19.8]], [[1, 29.6], [4, 30.6], [7.4, 29.2], [8.6, 27]], [[1.6, 50], [5, 48], [8.8, 44.6]], [[4, 71.6], [5.6, 73], [7.2, 71.6]]],
  Back: [[[3, 22], [6.6, 25], [7.2, 29.4], [4, 31]], [[0.8, 53.6], [4.6, 55.4], [8.6, 53]], [[3.8, 71.6], [5.6, 71], [7.4, 71.6]], [[5, 92], [5.2, 96]]],
}

const through = (pen: Pen, spots: readonly Spot[]) => {
  const between = ([ax, ay]: Spot, [bx, by]: Spot): Spot => [(ax + bx) / 2, (ay + by) / 2]
  pen.moveTo(...spots[0]!)
  for (let i = 1; i < spots.length - 1; i++) pen.quadraticCurveTo(...spots[i]!, ...i === spots.length - 2 ? spots[i + 1]! : between(spots[i]!, spots[i + 1]!))
}
const mirrored = (spots: readonly Spot[]): Spot[] => spots.map(([x, y]) => [-x, y])

/** Draws the outline of a person, centred on `x`, with the top of the head at `y`. */
export const drawFigure = (pen: Pen, { x, y, height, side, ink }: { x: number; y: number; height: number; side: 'Front' | 'Back'; ink: string }) => {
  const scale = height / 100
  pen.save()
  pen.translate(x, y)
  pen.scale(scale, scale)
  pen.strokeStyle = ink
  pen.lineJoin = pen.lineCap = 'round'
  pen.lineWidth = 0.7 / scale
  pen.beginPath()
  for (const half of [OUTLINE, mirrored(OUTLINE)]) through(pen, half)
  pen.stroke()
  pen.lineWidth = 0.4 / scale
  pen.beginPath()
  for (const line of DETAILS[side]) for (const half of [line, mirrored(line)]) through(pen, half)
  if (side === 'Back') { pen.moveTo(0, 17); pen.lineTo(0, 53) }
  pen.stroke()
  pen.restore()
}
