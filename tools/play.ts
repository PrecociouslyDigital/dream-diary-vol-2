import { finish, isPlaying, openGame, watch } from './browser.ts'

const [start = 'boardwalk', keys = 'KeyW', seconds = '20', build] = process.argv.slice(2)

const { browser, url } = await openGame(build === 'built' ? 'built' : 'source')
const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
const problems = watch(page)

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
await page.goto(`${url}?start=${start}`)
await isPlaying(page)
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
  if (busiest.triangles > 0) {
    const usual = theirs.map(f => f.triangles).filter(n => n > 0).toSorted((a, b) => a - b)
    console.log(`${scene}: drew up to ${(busiest.triangles / 1e6).toFixed(1)} million triangles, at ${busiest.feet}, and usually ${(usual[Math.floor(usual.length / 2)]! / 1e6).toFixed(1)}`)
  }
}
console.log(`feet ended at ${await page.evaluate(() => document.documentElement.dataset['feet'])}`)
finish(problems)
