import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'

const [start = 'boardwalk', keys = 'KeyW', seconds = '20', build] = process.argv.slice(2)

const server = build === 'built' ? await preview({ preview: { port: 0 } }) : await (await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'error' })).listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
const problems: string[] = []
page.on('pageerror', e => problems.push(e.message))
page.on('console', m => { if (m.type() === 'error') problems.push(m.text()) })

await page.addInitScript(() => {
  const frames: { scene: string; took: number; triangles: number; feet: string }[] = []
  Object.assign(window, { frames })
  let last = performance.now()
  const frame = () => {
    const now = performance.now()
    const { scene = 'loading', triangles, feet = '' } = document.documentElement.dataset
    frames.push({ scene, took: now - last, triangles: Number(triangles ?? 0), feet })
    last = now
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
})
const opened = performance.now()
await page.goto(`${server.resolvedUrls!.local[0]!}?start=${start}`)
await page.waitForSelector('html[data-scene]', { state: 'attached', timeout: 90_000 })
console.log(`ready after ${((performance.now() - opened) / 1000).toFixed(1)} s`)
await page.mouse.click(160, 90)
for (const key of keys.split('+')) await page.keyboard.down(key)
await page.mouse.down()
await page.waitForTimeout(Number(seconds) * 1000)
await page.screenshot({ path: 'shots/play.png' })

type Frame = { scene: string; took: number; triangles: number; feet: string }
const frames = await page.evaluate(() => (window as unknown as { frames: Frame[] }).frames)
const scenes = [...new Set(frames.map(f => f.scene))].filter(s => s !== 'loading')
for (const scene of scenes) {
  const theirs = frames.filter(f => f.scene === scene)
  const inScene = theirs.map(f => f.took)
  const usual = inScene.toSorted((a, b) => a - b)[Math.floor(inScene.length / 2)]!
  console.log(`${scene}: a usual frame took ${usual.toFixed(0)} ms, the first ones ${inScene.slice(0, 5).map(t => t.toFixed(0)).join(', ')}, and the slowest ${Math.max(...inScene).toFixed(0)}`)
  const busiest = theirs.reduce((a, b) => b.triangles > a.triangles ? b : a)
  if (busiest.triangles > 0) console.log(`${scene}: drew up to ${(busiest.triangles / 1e6).toFixed(1)} million triangles, at ${busiest.feet}`)
}
console.log(`feet ended at ${await page.evaluate(() => document.documentElement.dataset['feet'])}`)
if (problems.length > 0) { console.error([...new Set(problems)].join('\n')); process.exitCode = 1 }
await browser.close()
process.exit()
