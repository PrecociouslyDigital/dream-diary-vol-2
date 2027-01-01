import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { Vector3 } from 'three'
import { ADD_STOPS, BUTTONS, CARD, cardLines, drag, furthest, letGo, MENU, OPENED, OPTIONS, SCREEN, scrolled, SEARCH, SHEET, sheetTop, START, STRIP, tap, tick, turn, type App, type Point, type Tab } from '../src/dreams/there/app.ts'
import { birdCall } from '../src/dreams/there/birds.ts'
import { copies, kerbs, middleOf, doorAt, doorInReach, DOORWAY, FLOORS, PERIOD, planSolids, rows, SIDES, SIGHT, STREET, STOOP, toBlock, TO_KERB, viewOfSide, wayBack } from '../src/dreams/there/block.ts'
import { miles, minutes, MODES, route, THERE } from '../src/dreams/there/routes.ts'
import { BEGINNING, isPhoneUp, next, type Moment, type Story } from '../src/dreams/there/story.ts'
import { Body, startPhysics } from '../src/engine/physics.ts'
import { walk, type Stop } from './walk.ts'

before(startPhysics)

const PAVEMENT = (STREET.kerb + STREET.fence) / 2 - 0.6
const report = (body: Body) => `stopped at ${body.feet.toArray().map(n => n.toFixed(2))}`

test('the pavement is clear along every side of the crossing', () => {
  const far = PERIOD / 2
  const body = new Body(planSolids(), [-far, 0, -PAVEMENT - 0.9])
  const lane = PAVEMENT + 0.9
  for (const stop of [[far, -lane], [far, lane], [-far, lane], [-lane, lane], [-lane, far], [lane, far], [lane, -far], [-lane, -far]] as const satisfies readonly Stop[]) {
    walk(body, [stop])
    // One walk times out before the end of a long stretch, so walk again.
    walk(body, [stop])
    assert.ok(Math.hypot(body.feet.x - stop[0], body.feet.z - stop[1]) < 0.2, `towards ${stop}: ${report(body)}`)
  }
  body.dispose()
})

test('every front door can be reached up its stairs', () => {
  const solids = planSolids()
  const offset = PERIOD / 2
  for (const side of SIDES) for (const [i, house] of rows[side]!.entries()) {
    const along = middleOf(i) + doorAt(house)
    const spot = (out: number) => { const { at: [x, , z] } = toBlock({ side, along, out }); return [x + offset, z + offset] as const }
    const [x, z] = spot(STOOP.run + 0.9)
    const body = new Body(solids, [x, 0, z])
    walk(body, [spot(0.5)])
    assert.ok(Math.abs(body.feet.y - FLOORS.parlour) < 0.35, `house ${i} on side ${side}: ${report(body)}`)
    body.dispose()
  }
})

test('nobody can leave: walking past the middle of a block brings you back inside the same square', () => {
  for (let x = -300; x <= 300; x += 7.3) for (let z = -300; z <= 300; z += 11.9) {
    const by = wayBack(x, z)
    assert.ok(Math.abs(x + by.x) <= PERIOD / 2 + 1e-9 && Math.abs(z + by.z) <= PERIOD / 2 + 1e-9)
    assert.ok(Number.isInteger(Math.round(by.x / PERIOD * 1e6) / 1e6))
  }
})

test('from anywhere on the pavement, there are blocks as far as the haze', () => {
  const isBuilt = (x: number, z: number) => copies.some(([i, j]) => Math.abs(x - i) <= PERIOD / 2 && Math.abs(z - j) <= PERIOD / 2)
  for (let along = -PERIOD / 2; along <= PERIOD / 2; along += 4) for (const across of [-9, 0, 9]) for (const way of [-1, 1]) {
    const end = along + way * (SIGHT - 5)
    assert.ok(isBuilt(end, across) && isBuilt(across, end), `nothing at ${end.toFixed(0)} from ${along.toFixed(0)}`)
  }
})

test('only a few cars are parked', () => {
  const cars = kerbs.flatMap(k => k.cars)
  assert.ok(cars.length > 0 && cars.length <= 12, `${cars.length} cars`)
  for (const { spot } of cars) assert.ok(spot.out > TO_KERB)
})

test('every way to get There follows the streets and ends up There', () => {
  for (const mode of MODES) {
    const places = route(mode, 'you', 'there')
    assert.deepEqual(places.at(-1), THERE)
    for (const [i, [a, s]] of places.slice(1).entries()) assert.ok(a === places[i]![0] || s === places[i]![1], `${mode.name} cuts through a block`)
    assert.deepEqual(route(mode, 'there', 'you'), places.toReversed())
    assert.equal(minutes(mode, 'there', 'you'), minutes(mode, 'you', 'there'))
    assert.ok(miles(places) > 0)
  }
  const named = (name: string) => minutes(MODES.find(m => m.name === name)!, 'you', 'there')
  assert.ok(named('Walking faster') < named('Walking'))
  assert.ok(named('Driving (speeding)') < named('Driving'))
})

const step = (story: Story, moment: Partial<Moment>) => next(story, { seconds: 1 / 60, metresWalked: 0, wantsPhone: false, ...moment })
const wait = (story: Story, seconds: number, metresWalked: number) => {
  const lines: string[] = []
  for (let t = 0; t < seconds; t += 1 / 60) {
    const after = step(story, { metresWalked })
    story = after.story
    if (after.says) lines.push(after.says)
  }
  return { story, lines }
}

test('the dreamer gets lost, remembers the phone, and wakes up after putting it away', () => {
  assert.deepEqual(wait(BEGINNING, 10, 5).lines, [])
  assert.ok(isPhoneUp(step(BEGINNING, { wantsPhone: true }).story))
  const { story, lines } = wait(BEGINNING, 10, 40)
  assert.deepEqual(lines, ["I don't know how to get there.", 'I should check google maps.'])
  const up = step(story, { wantsPhone: true }).story
  assert.ok(isPhoneUp(up))
  assert.equal(wait(up, 30, 40).story.kind, 'navigating')
  assert.equal(step(up, { wantsPhone: true }).story.kind, 'over')
})

test('someone who stands still gets lost too', () => {
  assert.equal(wait(BEGINNING, 60, 0).lines.length, 2)
})

test('after four minutes, the dreamer remembers which key takes out the phone, once', () => {
  const { story } = wait(BEGINNING, 10, 40)
  assert.deepEqual(wait(story, 230, 40).lines, [])
  assert.deepEqual(wait(story, 900, 40).lines, ['I can pull out my phone with Tab'])
  assert.ok(isPhoneUp(step(wait(story, 300, 40).story, { wantsPhone: true }).story))
})

test('walking up to a crossing never makes the trees around the corner appear', () => {
  const offset = PERIOD / 2
  for (let along = -PERIOD / 2; along <= PERIOD / 2; along += 0.5) for (const across of [-9, -6, 0, 6, 9]) for (const [x, z] of [[along, across], [across, along]] as const) {
    for (const [i, j] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) for (const side of SIDES) {
      const isBehind = viewOfSide(side, x - i * offset, z - j * offset) === 'hidden'
      const { at: [tx, , tz] } = toBlock({ side, along: 0, out: 0 })
      const facesAway = Math.abs(x) > Math.abs(z) || Math.abs(z) <= 10 && Math.abs(x) <= 10 ? tz * j > 0 : tx * i > 0
      assert.ok(!isBehind || facesAway, `side ${side} of block ${i},${j} from ${x},${z}`)
    }
  }
})

const TABS: readonly Tab[] = MODES.map((_, i) => ({ left: i * 160, width: 133 }))
const settle = (app: App) => { for (let i = 0; i < 300; i++) app = tick(app, 1 / 60, { metresWalked: 0, roll: () => 0.5 }); return app }
const press = (app: App, ...points: Point[]) => points.reduce((now, point) => tap(now, TABS, point), app)
const DOTS = { x: CARD.iconsX, y: CARD.from }
const item = (i: number) => ({ x: MENU.left + 60, y: MENU.first + i * MENU.gap })
const FROM_FIELD = { x: 300, y: CARD.from }
const TO_FIELD = { x: 300, y: CARD.from + CARD.gap }
const ADD = { x: ADD_STOPS.left + 40, y: SHEET.buttons + 60 }
const RESULT = { x: 300, y: SEARCH.first }

test('the menu opens the options, shares, and refreshes', () => {
  assert.equal(press(OPENED, DOTS, item(0)).page.kind, 'options')
  assert.ok(press(OPENED, DOTS, item(1)).toast > 0)
  const refreshed = press(OPENED, DOTS, item(2))
  assert.ok(refreshed.lookup > 0)
  assert.equal(settle(refreshed).lookup, 0)
  assert.equal(press(OPENED, DOTS, { x: 60, y: 900 }).page.kind, 'directions')
})

test('starting the trip puts the phone away, once the trip has been looked up', () => {
  const start = { x: START.left + 40, y: SHEET.buttons + 60 }
  assert.ok(!press(OPENED, start).hasStarted)
  assert.ok(press(settle(OPENED), start).hasStarted)
})

test('the ferry switch works, and its page closes', () => {
  const on = press(OPENED, { x: BUTTONS.options, y: BUTTONS.y }, { x: 800, y: OPTIONS.switchY })
  assert.ok(on.avoidsFerries)
  assert.deepEqual(press(on, { x: OPTIONS.closeX, y: OPTIONS.closeY }).page, OPENED.page)
})

test('reversing twice changes nothing', () => {
  const swap = { x: CARD.iconsX, y: CARD.from + CARD.gap }
  assert.deepEqual([press(OPENED, swap).from, press(OPENED, swap).to], ['there', 'you'])
  assert.deepEqual([press(OPENED, swap, swap).from, press(OPENED, swap, swap).to], [OPENED.from, OPENED.to])
})

test('every search result is There', () => {
  for (let i = 0; i < SEARCH.results; i++) {
    const result = { x: 300, y: SEARCH.first + i * SEARCH.gap }
    assert.equal(press(OPENED, FROM_FIELD, result).from, 'there')
    assert.equal(press(OPENED, TO_FIELD, result).to, 'there')
  }
})

test('every stop you add is There, and there is always room for the card', () => {
  let app = OPENED
  for (let stops = 1; stops <= 12; stops++) {
    app = press(settle(app), ADD, RESULT)
    assert.equal(app.stops, stops)
    assert.ok(app.lookup > 0)
    const lines = cardLines(app)
    assert.ok(lines.at(-1)!.y < SHEET.down - 300)
    for (const line of lines.slice(1, -1)) assert.match(line.text, stops <= CARD.stops ? /^There$/ : new RegExp(`^${stops} stops$`))
    const reversed = press(app, { x: CARD.iconsX, y: lines.at(-1)!.y })
    assert.deepEqual([reversed.from, reversed.to, reversed.stops], ['there', 'you', stops])
  }
})

test('the sheet snaps up or down, then scrolls for as long as you like', () => {
  const pulled = (by: number) => settle(letGo(drag(OPENED, TABS, { x: 400, y: 1600 }, { x: 0, y: -by })))
  assert.equal(sheetTop(pulled(200)), SHEET.down)
  assert.equal(sheetTop(pulled(900)), SHEET.up)
  let app = pulled(900)
  for (let i = 0; i < 200; i++) app = settle(turn(app, TABS, { x: 400, y: 1600 }, 1))
  assert.equal(sheetTop(app), SHEET.up)
  assert.ok(scrolled(app) > SCREEN.height * 10)
  const strip = { x: STRIP.left + 60, y: STRIP.top + 60 - (SHEET.down - SHEET.up) }
  assert.equal(tap(app, TABS, strip).chosen, 0)
})

test('the picked mode is always in view', () => {
  let app = OPENED
  for (const by of [...MODES.map(() => 1), ...MODES.map(() => -1)]) {
    app = settle(turn(app, TABS, { x: 400, y: STRIP.top + 60 }, by))
    const { left, width } = TABS[app.chosen]!
    assert.ok(left - app.scroll >= -1 && STRIP.left + left + width - app.scroll <= SCREEN.width, MODES[app.chosen]!.name)
    assert.ok(app.scroll <= furthest(TABS))
  }
})

test('birds take turns, and so do the sides of the street', () => {
  const calls = [0, 1, 2, 3, 4, 5].map(turn => birdCall(turn, { x: 30, z: -6 }, 0))
  assert.deepEqual(calls.map(c => Math.sign(c.at.z)), [-1, 1, -1, 1, -1, 1])
  assert.equal(new Set(calls.map(c => `${c.id} ${c.at.z}`)).size, 6)
  assert.ok(Math.abs(birdCall(0, { x: 6, z: 30 }, 0).at.x) < 6)
})

test('trees stand clear of the middle of the crossing', () => {
  for (const tree of kerbs.flatMap(k => k.trees)) assert.ok(new Vector3(...toBlock(tree).at).length() > 10)
})

test('every front door can be tried from its top step, and from nowhere else', () => {
  const EYES = 1.62
  const look = (from: Vector3, to: Vector3) => doorInReach(from.toArray(), to.clone().sub(from).normalize().toArray())
  for (const [i, j] of [[-0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]] as const) for (const side of SIDES) rows[side]!.forEach((house, n) => {
    const spot = (along: number, out: number, up: number) => {
      const { at: [x, y, z] } = toBlock({ side, along: middleOf(n) + doorAt(house) + along, out, up })
      return new Vector3(x + i * PERIOD, y, z + j * PERIOD)
    }
    const step = spot(0.2, 0.5, FLOORS.parlour + EYES)
    const knob = spot(0, -DOORWAY.behind, FLOORS.parlour + DOORWAY.knob)
    const tried = look(step, knob)
    assert.ok(tried && new Vector3(...tried).distanceTo(knob) < 0.01, `can't try the door of house ${n} on side ${side}`)
    assert.equal(look(spot(0, 0.5, FLOORS.parlour + EYES), spot(-house.door * 1.1, 0, FLOORS.parlour + 1.2)), undefined, 'the wall beside it')
    assert.equal(look(step, spot(0.2, 5, FLOORS.parlour)), undefined, 'the street')
    assert.equal(look(step, spot(0, -DOORWAY.behind, FLOORS.parlour + 2.8)), undefined, 'the window over it')
    assert.equal(look(spot(0, 3.5, EYES), knob), undefined, 'from the pavement')
  })
})
