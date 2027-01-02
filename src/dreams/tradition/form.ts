/** US letter, in points */
export const PAPER = { width: 612, height: 792 }
export const MARGIN = 34
export type Box = { x: number; y: number; width: number; height: number }
export type Point = { x: number; y: number }

type Answer =
  | { as: 'writing' }
  | { as: 'checks'; columns: number; choices: readonly string[] }
  | { as: 'time' }
  | { as: 'figures' }
  | { as: 'narrative' }
  | { as: 'signature' }
export type Question = { label: string; note?: string } & Answer
type Block = Question | { across: readonly (readonly [share: number, block: Block])[] } | { down: readonly (readonly [height: number, block: Block])[] }

const write = (label: string, note?: string): Question => ({ label, as: 'writing', ...note ? { note } : {} })
const check = (label: string, note: string, columns: number, choices: readonly string[]): Question => ({ label, note, as: 'checks', columns, choices })
const INJURIES = ['No injury', 'Physical injury', 'Substantial physical injury', 'Serious physical injury']

type Part = { title: string; side?: string; height: number; block: Block }
const FACTS: readonly Part[] = [
  {
    title: 'Incident', height: 140, side: 'Print in black ink.',
    block: {
      down: [
        [42, { across: [[28, write('Date of incident', '(month, day, year)')], [28, { label: 'Time', as: 'time' }], [22, write('District')], [22, write('Precinct')]] }],
        [42, write('Location of incident', '(street address, floor, apartment number)')],
        [56, check('Basis for encounter', '(check only one box)', 4, ['Crime in progress', 'Past crime', 'Suspicious activity', 'Person in crisis', 'Traffic stop', 'Warrant', 'Crowd control', 'Person in custody', 'Home visit', 'Barricaded person', 'Ambush of officer', 'Other'])],
      ],
    },
  },
  {
    title: 'Officer', height: 118,
    block: {
      down: [
        [42, { across: [[54, write('Name', '(last, first, middle initial)')], [24, write('Rank')], [22, write('Badge number')]] }],
        [42, { across: [[54, write('Assignment at time of incident')], [24, write('Race')], [22, write('Sex')]] }],
        [34, check('Injury to officer', '(check only one box)', 4, INJURIES)],
      ],
    },
  },
  {
    title: 'Subject', height: 124,
    block: {
      down: [
        [42, { across: [[48, write('Name', '(last, first, middle initial)')], [14, write('Age')], [22, write('Race')], [16, write('Sex')]] }],
        [48, check('Force used against officer', '(check all that apply)', 4, ['None', 'Verbal threat', 'Physical force', 'Blunt object', 'Cutting instrument', 'Firearm', 'Vehicle', 'Other'])],
        [34, check('Injury to subject', '(check only one box)', 5, ['No injury', 'Physical injury', 'Substantial injury', 'Serious injury', 'Death'])],
      ],
    },
  },
  {
    title: 'Force Used by Officer', height: 238,
    block: {
      across: [
        [60, {
          down: [
            [56, check('Type of force', '(check all that apply)', 3, ['Physical force', 'Pepper spray', 'Electrical weapon', 'Impact weapon', 'Firearm', 'Police canine', 'Restraining blanket', 'Verbal command', 'Other'])],
            [46, { across: [[33, write('Shots fired')], [33, write('Shots on target')], [34, write('Distance', '(feet)')]] }],
            [86, write('Steps taken to avoid the use of force')],
            [50, write('Medical aid given')],
          ],
        }],
        [40, { label: 'Mark points of contact on the figures.', as: 'figures' }],
      ],
    },
  },
]

export const SHEETS = ['facts', 'narrative'] as const
export type Sheet = (typeof SHEETS)[number]
export type Field = Question & { number: number; sheet: Sheet; box: Box }
export type Bar = { title: string; number: number; box: Box; side?: { text: string; box: Box } }

const lay = (block: Block, { x, y, width, height }: Box): { question: Question; box: Box }[] => {
  if ('across' in block) {
    const whole = block.across.reduce((sum, [share]) => sum + share, 0)
    let used = 0
    return block.across.flatMap(([share, part]) => {
      const box = { x: x + used / whole * width, y, width: share / whole * width, height }
      used += share
      return lay(part, box)
    })
  }
  if ('down' in block) {
    let top = y
    return block.down.flatMap(([tall, part]) => {
      const box = { x, y: top, width, height: tall }
      top += tall
      return lay(part, box)
    })
  }
  return [{ question: block, box: { x, y, width, height } }]
}

const WIDTH = PAPER.width - MARGIN * 2
const SIDE = 17
const BAR = 13
/** The bottom rule of both sheets. The small print goes below it. */
export const FOOT = 752
export const HEADER: Box = { x: MARGIN, y: 30, width: WIDTH, height: 50 }
/** The line at the top of the second sheet. */
export const CONTINUED: Box = { x: MARGIN, y: 30, width: WIDTH, height: 14 }

const layParts = (parts: readonly Part[], from: number, startAt: number) => {
  const bars: Bar[] = []
  const asked: { question: Question; box: Box }[] = []
  let y = from
  for (const [i, { title, side, height, block }] of parts.entries()) {
    const body = { x: MARGIN, y: y + BAR, width: WIDTH, height }
    bars.push({ title, number: startAt + i, box: { ...body, y, height: BAR }, ...side ? { side: { text: side, box: { ...body, width: SIDE } } } : {} })
    asked.push(...lay(block, side ? { ...body, x: MARGIN + SIDE, width: WIDTH - SIDE } : body))
    y += BAR + height
  }
  return { bars, asked }
}

export const OFFICE: Box = { x: MARGIN, y: FOOT - 28, width: WIDTH, height: 28 }
export const SIGN: Box = { x: MARGIN, y: OFFICE.y - 66, width: WIDTH, height: 66 }
/** Width of the "Sign Here" column */
export const SIGN_HERE = 50
/** Height of the oath */
export const OATH = 20
const SIGNING = { across: [[72, { label: 'Signature of officer', as: 'signature' }], [28, write('Date')]] } satisfies Block

const facts = layParts(FACTS, HEADER.y + HEADER.height, 1)
const top = CONTINUED.y + CONTINUED.height
const narrative = layParts([{ title: 'Narrative', height: SIGN.y - top - BAR, block: { label: '', as: 'narrative' } }], top, FACTS.length + 1)
export const BARS: Record<Sheet, readonly Bar[]> = { facts: facts.bars, narrative: narrative.bars }

const signing = lay(SIGNING, { x: MARGIN + SIGN_HERE, y: SIGN.y + OATH, width: WIDTH - SIGN_HERE, height: SIGN.height - OATH })
/** Every place the officer has to write. */
export const FIELDS: readonly Field[] = [
  ...facts.asked.map(asked => ({ ...asked, sheet: 'facts' as const })),
  ...[...narrative.asked, ...signing].map(asked => ({ ...asked, sheet: 'narrative' as const })),
].map(({ question, box, sheet }, i) => ({ ...question, number: i + 1, box, sheet }))
