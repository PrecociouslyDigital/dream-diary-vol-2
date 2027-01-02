// A page where someone can try filling in the report.
import { CRAYONS, type Crayon } from '../src/dreams/tradition/crayon-box.ts'
import { PAPER, SHEETS, type Point } from '../src/dreams/tradition/form.ts'
import { drag, isSigned, lift, press, UNSIGNED, wait } from '../src/dreams/tradition/signature.ts'
import { loadReport } from '../src/dreams/tradition/report.ts'


const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const table = document.querySelector('main')!
const report = await loadReport()
const canvases = SHEETS.map(sheet => report.canvases[sheet])
table.prepend(...canvases)

let isLeaning = false
let current = 0
let held: Crayon = 'red'
let last: { at: Point; time: number } | undefined
let startedAt: number | undefined
let signature = UNSIGNED
/** How far down the table the mouse is, from 0 to 1. Scrolls a sheet that is taller than the table. */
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
    startedAt ??= performance.now()
    const at = spot(canvas, e)
    report.draw(sheet, at, { x: at.x + 0.5, y: at.y }, CRAYONS[held], 0.8)
    last = { at, time: e.timeStamp }
    signature = press(signature, sheet, at)
  })
  canvas.addEventListener('pointermove', e => {
    if (!last) return
    const at = spot(canvas, e)
    const far = Math.hypot(at.x - last.at.x, at.y - last.at.y)
    if (far < 1) return
    // A slow crayon presses harder.
    const speed = far / Math.max(1, e.timeStamp - last.time)
    report.draw(sheet, last.at, at, CRAYONS[held], e.pointerType === 'pen' ? e.pressure : 1 / (1 + speed * 2))
    signature = drag(signature, last.at, at)
    last = { at, time: e.timeStamp }
  })
  for (const name of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(name, () => {
    if (!last) return
    last = undefined
    signature = lift(signature)
  })
})
table.addEventListener('pointermove', e => {
  if (!isLeaning || e.pointerType === 'touch') return
  follow(e)
  // Captures so that the sheet slides before the crayon draws on it.
}, { capture: true })
table.addEventListener('transitionend', () => { if (isLeaning) table.classList.add('following') })
addEventListener('resize', arrange)

const isKey = (key: string): key is keyof typeof move => key in move
addEventListener('keydown', e => { const key = e.key.toLowerCase(); if (isKey(key) && !e.repeat) go(key) })
for (const key of ['w', 's', 'a', 'd'] as const) find(key).addEventListener('click', () => go(key))
/** The tip is at the left. */
const picture = (crayon: Crayon) => `<svg viewBox="0 0 110 16" width="110" height="16" style="color:${CRAYONS[crayon]}" aria-hidden="true">
<path fill="currentColor" d="M0 8 1 6 14 3V1h94q2 0 2 2v10q0 2-2 2H14v-2L1 10z"/><path fill="#fff4" d="M20 1h82v14H20z"/><path fill="#0006" d="M26 1h3v14h-3zM93 1h3v14h-3z"/><path fill="#0003" d="M1 10 14 13v2h94q2 0 2-2v-2H14L2 8.6z"/></svg>`
const hand = find('hand')
const homes = (Object.keys(CRAYONS) as Crayon[]).map(crayon => {
  const home = document.createElement('button')
  home.ariaLabel = crayon
  home.innerHTML = picture(crayon)
  home.addEventListener('click', () => pickUp(crayon))
  return { crayon, home }
})
find('crayons').append(...homes.map(({ home }) => home))
/** The crayon that was in the hand goes back to its own place. */
const pickUp = (wanted: Crayon) => {
  held = wanted
  hand.innerHTML = picture(held)
  for (const { crayon, home } of homes) home.ariaPressed = `${crayon === held}`
}
pickUp(held)
for (const name of ['pointerdown', 'pointermove'] as const) addEventListener(name, e => {
  hand.style.translate = `${e.clientX}px ${e.clientY}px`
  hand.hidden = false
})
document.documentElement.addEventListener('pointerleave', () => { hand.hidden = true })
find('again').addEventListener('click', () => {
  report.reset()
  signature = UNSIGNED
  pickUp('red')
  startedAt = undefined
  isLeaning = false
  document.body.classList.remove('over')
  go('s')
})
arrange()

let before = performance.now()
const tick = (now: number) => {
  signature = wait(signature, (now - before) / 1000)
  before = now
  if (isSigned(signature) && !document.body.classList.contains('over')) finish()
  requestAnimationFrame(tick)
}
requestAnimationFrame(tick)
