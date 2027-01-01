import { finish, isPlaying, openGame, watch } from './browser.ts'

// Skips through the dreams faster than they load. Draw calls are stubbed out, so the pauses are the game's own work.
const [start = 'boardwalk', skips = '3', holdUp = '0'] = process.argv.slice(2)
const { browser, url } = await openGame()
const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
const problems = watch(page)
await page.addInitScript(() => {
  for (const draw of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) WebGL2RenderingContext.prototype[draw] = () => {}
  const pauses: { scene: string; took: number }[] = []
  Object.assign(window, { pauses })
  new PerformanceObserver(list => {
    for (const { duration } of list.getEntries()) pauses.push({ scene: document.documentElement.dataset['scene'] ?? 'loading', took: duration })
  }).observe({ entryTypes: ['longtask'] })
})
const opened = performance.now()
const say = (what: string) => console.log(`${((performance.now() - opened) / 1000).toFixed(1)} s: ${what}`)
const current = () => page.evaluate(() => document.documentElement.dataset['scene'])

await page.goto(`${url}?start=${start}`)
await isPlaying(page)
say(`opened in ${await current()}`)
// Delays every download after the opening.
await page.route(/assets\//, async route => {
  await new Promise(resolve => setTimeout(resolve, Number(holdUp) * 1000))
  await route.continue()
})
await page.mouse.click(160, 90)
for (let i = 0; i < Number(skips); i++) {
  await page.waitForTimeout(1500)
  await page.evaluate(() => { dispatchEvent(new Event('blur')) })
  await page.getByText('skip', { exact: true }).click()
  await page.waitForTimeout(300)
  if (await current() === 'loading') {
    const isCovered = await page.evaluate(() => !document.querySelector('canvas')!.classList.contains('awake'))
    say(isCovered ? 'got ahead, so the loading screen is up' : 'got ahead, but the loading screen is not up')
    if (!isCovered) problems.push('The player could see an unloaded scene')
  }
  await isPlaying(page)
  say(`now in ${await current()}`)
}
const pauses = await page.evaluate(() => (window as unknown as { pauses: { scene: string; took: number }[] }).pauses)
for (const [scene, theirs] of Map.groupBy(pauses.filter(p => p.scene !== 'loading'), p => p.scene)) console.log(`${scene}: the longest pauses took ${theirs.map(p => Math.round(p.took)).toSorted((a, b) => b - a).slice(0, 5).join(', ')} ms`)
finish(problems)
