// A page where someone can try filling in the report.
import { FIELDS, PAPER, SHEETS, type Point } from '../src/dreams/tradition/form.ts'
import { loadReport } from '../src/dreams/tradition/report.ts'

const CRAYONS = { red: '#d3202c', blue: '#2456b8', green: '#2f8f3e', orange: '#ef7a1a' } as const
/** Seconds without drawing before a finished report ends the dream. */
const REST = 2

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const table = document.querySelector('main')!
const report = await loadReport()
const canvases = SHEETS.map(sheet => report.canvases[sheet])
table.prepend(...canvases)

let isLeaning = false
let current = 0
let colour: string = CRAYONS.red
let last: { at: Point; time: number } | undefined
let startedAt: number | undefined
let ending: ReturnType<typeof setTimeout> | undefined
/** How far down the table the mouse is, from 0 to 1. A sheet taller than the table slides to follow it. */
let down = 0

const arrange = () => {
  const { clientWidth: width, clientHeight: height } = table
  const gap = 24
  const small = Math.min((width - gap * 3) / 2 / PAPER.width, (height - gap * 2) / PAPER.height)
  const large = Math.min((width - 16) / PAPER.width, height * 1.5 / PAPER.height)
  const scale = isLeaning ? large : small
  const apart = PAPER.width * scale + gap
  const spare = height - PAPER.height * scale
  const top = spare > 0 ? spare / 2 : spare * down
  canvases.forEach((canvas, i) => {
    const middle = width / 2 + (i - (isLeaning ? current : 0.5)) * apart
    canvas.style.transform = `translate(${middle - PAPER.width * scale / 2}px, ${top}px) scale(${scale})`
  })
  table.classList.toggle('leaning', isLeaning)
}
const show = () => {
  const blank = report.unanswered.length
  find('left').textContent = blank > 0 ? `${FIELDS.length - blank} of ${FIELDS.length} filled in` : 'Finished'
}
const move = { w: () => { isLeaning = true }, s: () => { isLeaning = false }, a: () => { current = (current + SHEETS.length - 1) % SHEETS.length }, d: () => { current = (current + 1) % SHEETS.length } }
const go = (key: keyof typeof move) => { last = undefined; table.classList.remove('following'); move[key](); arrange() }

const spot = (canvas: HTMLCanvasElement, e: PointerEvent): Point => {
  const { left, top, width } = canvas.getBoundingClientRect()
  return { x: (e.clientX - left) / width * PAPER.width, y: (e.clientY - top) / width * PAPER.width }
}
const finish = () => {
  const seconds = Math.round((performance.now() - startedAt!) / 1000)
  find('took').textContent = `The dream ends here. The report took ${Math.floor(seconds / 60)} min ${seconds % 60} s.`
  document.body.classList.add('over')
}
const follow = (e: PointerEvent) => {
  const { top, height } = table.getBoundingClientRect()
  down = Math.max(0, Math.min(1, (e.clientY - top - height * 0.1) / (height * 0.8)))
  arrange()
}

canvases.forEach((canvas, i) => {
  const sheet = SHEETS[i]!
  canvas.addEventListener('pointerdown', e => {
    if (!isLeaning) { current = i; go('w'); return }
    if (i !== current) { go(i > current ? 'd' : 'a'); return }
    canvas.setPointerCapture(e.pointerId)
    clearTimeout(ending)
    startedAt ??= performance.now()
    const at = spot(canvas, e)
    report.draw(sheet, at, { x: at.x + 0.5, y: at.y }, colour, 0.8)
    last = { at, time: e.timeStamp }
    show()
  })
  canvas.addEventListener('pointermove', e => {
    if (!last) return
    const at = spot(canvas, e)
    const far = Math.hypot(at.x - last.at.x, at.y - last.at.y)
    if (far < 1) return
    // A slow crayon presses harder.
    const speed = far / Math.max(1, e.timeStamp - last.time)
    report.draw(sheet, last.at, at, colour, e.pointerType === 'pen' ? e.pressure : 1 / (1 + speed * 2))
    last = { at, time: e.timeStamp }
  })
  for (const name of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(name, () => {
    if (!last) return
    last = undefined
    show()
    if (report.unanswered.length === 0) ending = setTimeout(finish, REST * 1000)
  })
})
table.addEventListener('pointermove', e => {
  if (!isLeaning || e.pointerType === 'touch') return
  follow(e)
})
table.addEventListener('transitionend', () => { if (isLeaning) table.classList.add('following') })
addEventListener('resize', arrange)

const isKey = (key: string): key is keyof typeof move => key in move
addEventListener('keydown', e => { const key = e.key.toLowerCase(); if (isKey(key) && !e.repeat) go(key) })
for (const key of ['w', 's', 'a', 'd'] as const) find(key).addEventListener('click', () => go(key))
for (const [name, wax] of Object.entries(CRAYONS)) {
  const crayon = document.createElement('button')
  crayon.ariaLabel = name
  crayon.ariaPressed = `${wax === colour}`
  crayon.style.setProperty('--wax', wax)
  crayon.addEventListener('click', () => {
    colour = wax
    for (const other of find('crayons').children) other.ariaPressed = `${other === crayon}`
  })
  find('crayons').append(crayon)
}
find('again').addEventListener('click', () => {
  report.reset()
  startedAt = undefined
  isLeaning = false
  document.body.classList.remove('over')
  go('s')
  show()
})
arrange()
show()
