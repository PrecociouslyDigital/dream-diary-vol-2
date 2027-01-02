import { FIELDS, type Point, type Sheet } from '../src/dreams/tradition/form.ts'
import type { loadReport } from '../src/dreams/tradition/report.ts'

type Report = Awaited<ReturnType<typeof loadReport>>
const [RED, BLUE, GREEN] = ['#d3202c', '#2456b8', '#2f8f3e']

/** Capital letters as lines through a grid 4 wide and 6 tall. Each pair of digits is a spot, and a space lifts the crayon. */
const LETTERS: Record<string, string> = {
  A: '062046 1434', B: '0600304132030343450600', C: '4110010516364 5'.replace(' ', ''), D: '06002042440600', E: '40000646 0333', F: '400006 0333', G: '411001051636454323', H: '0006 4046 0343', I: '2026', J: '4045361605', K: '0006 400346',
  L: '000646', M: '0600234046', N: '06004640', O: '10010516364541301000'.slice(0, 18), P: '06003041320303', R: '06003041320303 2346', S: '41301001123243453616 05'.replace(' ', ''), T: '0040 2026', U: '000516364540', V: '002640', W: '0016233640', X: '0046 4006', Y: '002340 2326',
  0: '103041453616050110', 1: '112026 1636', 2: '01103041420646', 4: '30044 4 3036'.replaceAll(' ', ''), 7: '004016', '?': '011030412323 2526',
}

const wobble = (by: number) => (Math.random() - 0.5) * by

/** Fills in every field, to show what a finished report looks like. Throws if it misses one. */
export const fillIn = (report: Report) => {
  const line = (sheet: Sheet, colour: string, spots: readonly Point[], press = 0.6) => {
    for (let i = 1; i < spots.length; i++) {
      const [from, to] = [spots[i - 1]!, spots[i]!]
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4))
      const at = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })
      for (let s = 0; s < steps; s++) report.draw(sheet, at(s / steps), at((s + 1) / steps), colour, press + wobble(0.5))
    }
  }
  const words = (sheet: Sheet, colour: string, text: string, x: number, y: number, tall: number) => {
    for (const letter of text) {
      const size = tall / 6 * (1 + wobble(0.2))
      const drop = wobble(tall * 0.16)
      for (const stroke of (LETTERS[letter] ?? '').split(' ')) {
        const spots = (stroke.match(/../g) ?? []).map(pair => ({ x: x + Number(pair[0]) * size * 0.95 + wobble(1), y: y + drop + Number(pair[1]) * size + wobble(1) }))
        line(sheet, colour, spots)
      }
      x += size * (letter === ' ' ? 3 : letter === 'I' ? 4 : 5.8)
    }
  }
  const field = (label: string, nth = 0) => FIELDS.filter(f => f.label === label)[nth]!
  const answer = (label: string, text: string, colour: string, nth = 0, tall = 19) => {
    const { sheet, box } = field(label, nth)
    words(sheet, colour, text, box.x + 9, box.y + 15 + (box.height - 15 - tall) / 2 - 1, tall)
  }
  const tick = (label: string, column: number, row: number, columns: number, colour: string) => {
    const { sheet, box } = field(label)
    const [x, y] = [box.x + 19 + column * (box.width - 16) / columns, box.y + 20 + row * 13]
    line(sheet, colour, [{ x: x - 5, y: y - 5 }, { x: x + 5, y: y + 6 }])
    line(sheet, colour, [{ x: x + 6, y: y - 6 }, { x: x - 5, y: y + 6 }])
  }
  answer('Date of incident', 'TODAY', BLUE)
  answer('Time', 'NIGHT', BLUE)
  answer('District', '2', BLUE)
  answer('Precinct', 'YES', BLUE)
  answer('Location of incident', 'UP THE STAIRS', BLUE)
  tick('Basis for encounter', 3, 2, 4, RED)
  answer('Name', 'ME', GREEN)
  answer('Rank', 'COP', GREEN)
  answer('Badge number', '1', GREEN)
  answer('Assignment at time of incident', 'DOOR', GREEN)
  answer('Race', '?', GREEN)
  answer('Sex', 'NO', GREEN)
  tick('Injury to officer', 0, 0, 4, RED)
  answer('Name', 'PAPER MAN', RED, 1)
  answer('Age', '0', RED)
  answer('Race', 'FLAT', RED, 1)
  answer('Sex', '?', RED, 1)
  tick('Force used against officer', 2, 0, 4, BLUE)
  tick('Injury to subject', 4, 0, 5, BLUE)
  tick('Type of force', 1, 1, 3, RED)
  answer('Shots fired', '1', RED, 0, 22)
  answer('Shots on target', '1', RED, 0, 22)
  answer('Distance', 'HALL', RED)
  answer('Steps taken to avoid the use of force', 'STAIRS', GREEN, 0, 28)
  answer('Medical aid given', 'TAPE', BLUE, 0, 22)
  const { box: figures } = field('Mark points of contact on the figures.')
  const scribble = (sheet: Sheet, colour: string, x: number, y: number, size: number, turns: number) =>
    line(sheet, colour, Array.from({ length: turns * 10 }, (_, i) => ({ x: x + Math.cos(i * 0.63) * size * (0.3 + i / turns / 14), y: y + Math.sin(i * 0.63) * size * (0.3 + i / turns / 14) })), 0.8)
  scribble('facts', RED, figures.x + figures.width * 0.26, figures.y + 66, 9, 3)

  const narrative = FIELDS.find(({ as }) => as === 'narrative')!.box
  const at = (x: number, y: number): Point => ({ x: narrative.x + x * narrative.width, y: narrative.y + y * narrative.height })
  const draw = (colour: string, spots: readonly (readonly [number, number])[]) => line('narrative', colour, spots.map(([x, y]) => at(x, y)))
  draw(GREEN, [[0.03, 0.9], [0.3, 0.9], [0.3, 0.8], [0.4, 0.8], [0.4, 0.7], [0.97, 0.7]])
  draw(BLUE, [[0.84, 0.7], [0.84, 0.3], [0.97, 0.3], [0.97, 0.7]])
  const person = (colour: string, x: number, y: number, size: number) => {
    const head = at(x, y)
    line('narrative', colour, Array.from({ length: 14 }, (_, i) => ({ x: head.x + Math.cos(i / 2) * size, y: head.y + Math.sin(i / 2) * size })))
    const body = (spots: readonly (readonly [number, number])[]) => line('narrative', colour, spots.map(([dx, dy]) => ({ x: head.x + dx * size, y: head.y + dy * size })))
    body([[0, 1], [0, 4]]); body([[-2, 6.4], [0, 4], [2, 6.4]]); body([[-2.2, 2.4], [0, 1.8], [2.4, 1.6]])
  }
  person(BLUE, 0.46, 0.5, 15)
  person(RED, 0.72, 0.49, 16)
  draw(RED, [[0.67, 0.55], [0.63, 0.51], [0.61, 0.46]])
  for (const y of [0.53, 0.545]) draw(RED, [[0.53, y], [0.6, y]])
  words('narrative', BLUE, 'HE HAD A KNIFE', narrative.x + 24, narrative.y + 34, 40)
  words('narrative', RED, 'BANG', narrative.x + 205, narrative.y + 150, 34)
  const { box: signature } = FIELDS.find(({ as }) => as === 'signature')!
  line('narrative', BLUE, Array.from({ length: 70 }, (_, i) => ({ x: signature.x + 26 + i * 2.9 + Math.sin(i * 0.9) * 7, y: signature.y + 27 + Math.cos(i * 0.9) * (12 - i * 0.12) })))
  answer('Date', 'TODAY', BLUE)
  if (report.unanswered.length > 0) throw new Error(`left blank: ${report.unanswered.map(({ number, label }) => `${number} ${label}`).join(', ')}`)
}
