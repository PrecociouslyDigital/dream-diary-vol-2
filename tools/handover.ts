import { finish, isPlaying, openGame, watch } from './browser.ts'

/** How many times slower the clock runs once the scene has changed. */
const SLOWER = 20
const PICTURES = 12
/** Milliseconds between keys. It is long because the game is very slow without a graphics card. */
const BETWEEN_KEYS = 8000

const [scene = 'brownstones', keys = 'Tab,Tab'] = process.argv.slice(2)
const { browser, url } = await openGame()
const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
const problems = watch(page)
await page.addInitScript(slower => {
  const nextFrame = requestAnimationFrame.bind(window)
  let real: number | undefined
  let shown = 0
  let speed = 1
  let scene: string | undefined
  window.requestAnimationFrame = draw => nextFrame(now => {
    shown = real === undefined ? now : shown + (now - real) * speed
    real = now
    draw(shown)
  })
  setInterval(() => {
    const now = document.documentElement.dataset['scene']
    if (scene !== undefined && now !== scene) speed = 1 / slower
    scene = now
  }, 1)
}, SLOWER)
await page.goto(`${url}?start=${scene}`)
await isPlaying(page)
await page.mouse.click(160, 90)
// Until the game holds the mouse, Tab leaves the page and pauses it.
while (!await page.evaluate(() => document.pointerLockElement !== null)) await page.waitForTimeout(200)
await page.waitForTimeout(3000)
const [last, ...before] = keys.split(',').toReversed()
for (const key of before.toReversed()) {
  await page.keyboard.press(key)
  await page.waitForTimeout(BETWEEN_KEYS)
}
const current = () => page.evaluate(() => document.documentElement.dataset['scene'])
// A key does nothing while the dreamer is still moving, so the last one is pressed until it works.
for (let tries = 0; await current() === scene; tries++) {
  if (tries === 20) throw new Error(`${keys} did not end ${scene}`)
  await page.keyboard.press(last!)
  await page.waitForTimeout(2500)
}
console.log(`now in ${await current()}`)

const pictures: string[] = []
while (pictures.length < PICTURES) {
  pictures.push((await page.screenshot()).toString('base64'))
  await page.waitForTimeout(400)
}
const strip = await browser.newPage({ viewport: { width: 960, height: 720 } })
await strip.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(3,320px)">${pictures.map(p => `<img src="data:image/png;base64,${p}">`).join('')}`)
await strip.screenshot({ path: 'shots/handover.png' })
console.log('shots/handover.png')
finish(problems)
