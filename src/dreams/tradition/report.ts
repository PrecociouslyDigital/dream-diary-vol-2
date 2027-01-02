import regular from '@fontsource/arimo/files/arimo-latin-400-normal.woff2?url'
import italic from '@fontsource/arimo/files/arimo-latin-400-italic.woff2?url'
import bold from '@fontsource/arimo/files/arimo-latin-700-normal.woff2?url'
import heavy from '@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2?url'
import { match } from 'ts-pattern'
import { use } from '../../engine/assets.ts'
import type { Pen } from '../../engine/pen.ts'
import { buildCrayon } from './crayon.ts'
import { drawFigure } from './figure.ts'
import { BARS, BLANK, CONTINUED, FIELDS, FOOT, HEADER, mark, MARGIN, OATH, OFFICE, PAPER, SHEETS, SIGN, SIGN_HERE, unanswered, type Box, type Field, type Point, type Sheet } from './form.ts'

/** Pixels to a point. */
const SCALE = 3
const [INK, PAPER_WHITE, SHADE] = ['#17171a', '#f7f5ee', '#dddbd4']

type Face = 'regular' | 'bold' | 'italic' | 'title'
const FACES: Record<Face, (size: number) => string> = {
  regular: size => `400 ${size}px Arimo, Arial, sans-serif`,
  bold: size => `700 ${size}px Arimo, Arial, sans-serif`,
  italic: size => `italic 400 ${size}px Arimo, Arial, sans-serif`,
  title: size => `800 semi-condensed ${size}px Archivo, "Arial Narrow", Arial, sans-serif`,
}

let loaded: Promise<unknown> | undefined
const loadFaces = () => {
  use('arimo')
  use('archivo')
  return loaded ??= Promise.all([
    new FontFace('Arimo', `url(${regular})`, { weight: '400' }), new FontFace('Arimo', `url(${italic})`, { weight: '400', style: 'italic' }),
    new FontFace('Arimo', `url(${bold})`, { weight: '700' }), new FontFace('Archivo', `url(${heavy})`, { weight: '100 900', stretch: '62% 125%' }),
  ].map(face => face.load().then(face => { document.fonts.add(face) }, () => undefined)))
}

/** Prints one line of text and returns the x where it ends. */
const print = (pen: Pen, text: string, x: number, y: number, face: Face = 'regular', size = 7, align: CanvasTextAlign = 'left') => {
  pen.font = FACES[face](size)
  pen.textAlign = align
  pen.fillStyle = INK
  pen.fillText(text, x, y)
  return x + pen.measureText(text).width
}
const rule = (pen: Pen, x: number, y: number, toX: number, toY: number, width = 0.5) => {
  pen.lineWidth = width
  pen.strokeStyle = INK
  pen.beginPath()
  pen.moveTo(x, y)
  pen.lineTo(toX, toY)
  pen.stroke()
}
const fill = (pen: Pen, { x, y, width, height }: Box, colour: string) => { pen.fillStyle = colour; pen.fillRect(x, y, width, height) }
const sideways = (pen: Pen, text: string, { x, y, width, height }: Box, size: number) => {
  pen.save()
  pen.translate(x + width / 2 + size * 0.35, y + height / 2)
  pen.rotate(-Math.PI / 2)
  print(pen, text, 0, 0, 'bold', size, 'center')
  pen.restore()
}
const checkbox = (pen: Pen, text: string, x: number, y: number) => {
  pen.lineWidth = 0.7
  pen.strokeStyle = INK
  pen.strokeRect(x, y - 6.2, 7, 7)
  print(pen, text, x + 10, y)
}

const printHeader = (pen: Pen) => {
  const { x, y, width, height } = HEADER
  const [left, right, bottom] = [x + 92, x + width - 116, y + height]
  print(pen, 'Form', x, y + 26, 'regular', 7)
  print(pen, '83-F', x + 19, y + 26, 'title', 25)
  print(pen, '(Rev. March 1994)', x, y + 39)
  print(pen, 'Use of Force Incident Report', (left + right) / 2, y + height / 2 + 7, 'title', 20, 'center')
  rule(pen, left, y, left, bottom)
  rule(pen, right, y, right, bottom)
  fill(pen, { x: right, y: y + 14, width: x + width - right, height: height - 14 }, SHADE)
  rule(pen, right, y + 14, x + width, y + 14)
  print(pen, 'For official use only', (right + x + width) / 2, y + 10, 'regular', 7, 'center')
  print(pen, 'Incident number', right + 4, y + 23)
}

const printBars = (pen: Pen, sheet: Sheet) => {
  for (const { title, number, box: { x, y, width, height }, side } of BARS[sheet]) {
    rule(pen, x, y, x + width, y, 1)
    fill(pen, { x, y, width: 36, height }, INK)
    pen.font = FACES.bold(8)
    pen.textAlign = 'center'
    pen.fillStyle = PAPER_WHITE
    pen.fillText(`Part ${['I', 'II', 'III', 'IV', 'V'][number - 1]}`, x + 18, y + 9.5)
    print(pen, title, x + 43, y + 9.8, 'bold', 8.5)
    rule(pen, x, y + height, x + width, y + height)
    if (side) sideways(pen, side.text, side.box, 8)
  }
}

const printAnswer = (pen: Pen, field: Field) => {
  const { x, y, width, height } = field.box
  match(field)
    .with({ as: 'writing' }, { as: 'narrative' }, { as: 'signature' }, () => undefined)
    .with({ as: 'time' }, () => { checkbox(pen, 'a.m.', x + width - 32, y + 17); checkbox(pen, 'p.m.', x + width - 32, y + 32) })
    .with({ as: 'checks' }, ({ choices, columns }) => {
      const wide = (width - 16) / columns
      const lines = Math.ceil(choices.length / columns)
      choices.forEach((choice, i) => checkbox(pen, choice, x + 16 + Math.floor(i / lines) * wide, y + 23 + i % lines * 13))
    })
    .with({ as: 'figures' }, () => {
      const tall = height - 30
      for (const [side, along] of [['Front', 0.26], ['Back', 0.74]] as const) {
        drawFigure(pen, { x: x + width * along, y: y + 14, height: tall, side, ink: INK })
        print(pen, side, x + width * along, y + height - 5, 'regular', 7, 'center')
      }
    })
    .exhaustive()
}

const printField = (pen: Pen, field: Field) => {
  const { number, label, note, as, box: { x, y, width, height } } = field
  if (x > MARGIN + 0.1) rule(pen, x, y, x, y + height)
  rule(pen, x, y + height, x + width, y + height)
  const isNumbered = field.sheet === 'facts'
  if (isNumbered) print(pen, `${number}`, x + 4, y + 8.5, 'bold')
  const after = print(pen, label, x + (isNumbered ? 16 : 4), y + 8.5, as === 'checks' || as === 'figures' ? 'bold' : 'regular')
  if (note) print(pen, note, after + 3, y + 8.5)
  printAnswer(pen, field)
}

const printContinued = (pen: Pen) => {
  const { x, y, width } = CONTINUED
  print(pen, 'Form 83-F (Rev. 3-94)', x, y + 10)
  print(pen, '2', x + width, y + 10, 'bold', 9, 'right')
  print(pen, 'Page', x + width - 9, y + 10, 'regular', 7, 'right')
}

const printSigning = (pen: Pen) => {
  const { x, y, width } = SIGN
  const [right, start] = [x + width, x + SIGN_HERE]
  rule(pen, x, y, right, y, 1)
  print(pen, 'Sign', x, y + 27, 'title', 16)
  print(pen, 'Here', x, y + 43, 'title', 16)
  rule(pen, start, y, start, y + OATH)
  print(pen, 'Under penalties of perjury, I declare that I have examined this report, and that to the best of my knowledge and belief,', start + 4, y + 8.5)
  print(pen, 'it is true, correct, and complete.', start + 4, y + 16.5)
  rule(pen, start, y + OATH, right, y + OATH)
}

const printOffice = (pen: Pen) => {
  const { x, y, width, height } = OFFICE
  const start = x + SIGN_HERE
  fill(pen, OFFICE, SHADE)
  rule(pen, x, y, x + width, y, 1)
  print(pen, 'Supervisor’s', x + 4, y + 12, 'bold')
  print(pen, 'use only', x + 4, y + 20, 'bold')
  for (const line of [start, x + 262, x + 400]) rule(pen, line, y, line, y + height)
  print(pen, 'Use of force was', start + 4, y + 17)
  checkbox(pen, 'Within policy', start + 64, y + 17)
  checkbox(pen, 'Not within policy', start + 124, y + 17)
  print(pen, 'Supervisor’s initials', x + 266, y + 8.5)
  print(pen, 'Date received', x + 404, y + 8.5)
}

const printFoot = (pen: Pen, sheet: Sheet) => {
  const [x, right, y] = [MARGIN, PAPER.width - MARGIN, FOOT + 9]
  rule(pen, x, FOOT, right, FOOT, 1)
  const revised = '(Rev. 3-94)'
  print(pen, revised, right, y, 'regular', 6.5, 'right')
  const number = right - pen.measureText(revised).width - 3
  print(pen, '83-F', number, y, 'title', 9, 'right')
  print(pen, 'Form', number - pen.measureText('83-F').width - 3, y, 'regular', 6.5, 'right')
  if (sheet !== 'facts') return
  print(pen, 'For Privacy Act and Paperwork Reduction Act Notice, see separate instructions.', x, y, 'bold', 6.5)
  print(pen, 'Cat. No. 20714K', x + 330, y, 'regular', 6.5)
}

const blankPage = () => Object.assign(document.createElement('canvas'), { width: PAPER.width * SCALE, height: PAPER.height * SCALE }).getContext('2d')!

const printSheet = (sheet: Sheet) => {
  const pen = blankPage()
  pen.scale(SCALE, SCALE)
  fill(pen, { x: 0, y: 0, ...PAPER }, PAPER_WHITE)
  if (sheet === 'facts') printHeader(pen)
  else { printContinued(pen); printSigning(pen); printOffice(pen) }
  printBars(pen, sheet)
  for (const field of FIELDS) if (field.sheet === sheet) printField(pen, field)
  printFoot(pen, sheet)
  return pen.canvas
}

const buildSheet = (sheet: Sheet) => {
  const printed = printSheet(sheet)
  const page = blankPage()
  const wipe = () => page.drawImage(printed, 0, 0)
  wipe()
  return { canvas: page.canvas, wipe, draw: buildCrayon(page, SCALE) }
}

/** The printed report, ready to be drawn on in crayon. */
export const loadReport = async () => {
  await loadFaces()
  const sheets = { facts: buildSheet('facts'), narrative: buildSheet('narrative') } satisfies Record<Sheet, unknown>
  let marks = BLANK
  return {
    canvases: { facts: sheets.facts.canvas, narrative: sheets.narrative.canvas },
    get unanswered() { return unanswered(marks) },
    /** Draws a straight line in points and counts it toward the fields. */
    draw(sheet: Sheet, from: Point, to: Point, colour: string, pressure: number) {
      marks = mark(marks, sheet, from, to)
      sheets[sheet].draw(from, to, colour, pressure)
    },
    /** Wipes off all the crayon. */
    reset() {
      marks = BLANK
      for (const sheet of SHEETS) sheets[sheet].wipe()
    },
  }
}
